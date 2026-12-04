// Admin user management (migration 20261130020000, functions admin-manage-user / owner-passcode)
// against the TEST project (.env.staging). Builds throwaway users with the service role,
// drives the edge functions as admin / staff-with-permission / nobody, then deletes everything.
// owner-passcode `request` needs app_settings (settings foundation); codes are issued here
// through the same SQL function the edge function uses.
// Run: node scripts/verify-user-management.cjs
const proj = require("path").resolve(__dirname, "..");
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto"); // password suffix only
const fs = require("fs");
const envFile = fs.existsSync(proj + "/.env.staging") ? proj + "/.env.staging" : require("path").resolve(proj, "../../../.env.staging");
const env = Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }));
const URL = env.STAGING_SUPABASE_URL, ANON = env.STAGING_SUPABASE_ANON_KEY, SVC_KEY = env.STAGING_SUPABASE_SERVICE_ROLE_KEY;
const svc = createClient(URL, SVC_KEY, { auth: { persistSession: false } });
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };
const PW = "Verify-" + crypto.randomBytes(6).toString("hex");
const tag = Date.now().toString(36);
const made = [];
let realOwner = null;

async function login(email, password) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(email + ": " + error.message);
  c.uid = data.user.id; return c;
}
async function mkEmail(label, role, perms = []) {
  const email = `um-${label}-${tag}@mock.enen.test`;
  const { data, error } = await svc.auth.admin.createUser({ email, password: PW, email_confirm: true, user_metadata: { full_name: `UM ${label}` } });
  if (error) throw error;
  const id = data.user.id; made.push(id);
  if (role !== "client") {
    await svc.from("user_roles").delete().eq("user_id", id);
    await svc.from("user_roles").insert({ user_id: id, role });
  }
  if (perms.length) await svc.from("user_permissions").insert(perms.map((permission) => ({ user_id: id, permission })));
  return { id, email };
}
async function mkWorker(n) {
  const phone = `+92300999${String(n).padStart(4, "0")}`;
  const { data, error } = await svc.auth.admin.createUser({ phone, phone_confirm: true, user_metadata: { full_name: `UM worker ${n}`, requested_role: "worker" } });
  if (error) throw error;
  made.push(data.user.id); return { id: data.user.id, phone };
}
const call = (c, body) => c.functions.invoke("admin-manage-user", { body });
// supabase-js throws FunctionsHttpError on non-2xx; read the status + message.
async function res(p) {
  const { data, error } = await p;
  if (!error) return { status: 200, data };
  const r = error.context; let body = {};
  try { body = await r.json(); } catch { /* not json */ }
  return { status: r?.status ?? 0, data: body };
}
const prof = async (id) => (await svc.from("profiles").select("*").eq("id", id).single()).data;
async function issue(by, purpose, target, code) {
  const r = await svc.rpc("issue_owner_code", { _purpose: purpose, _target: target, _by: by, _code: code });
  if (r.error) throw r.error; return r.data;
}

(async () => {
  const admin = await login("admin@mock.enen.test", env.MOCK_PASSWORD);
  await svc.from("owner_action_codes").delete().eq("requested_by", admin.uid);
  const [w1, w2] = [await mkWorker(1), await mkWorker(2)];
  const client = await mkEmail("client", "client");
  const client2 = await mkEmail("client2", "client");
  const eE = await mkEmail("empedit", "staff", ["employees.update"]);
  const eC = await mkEmail("clientedit", "staff", ["clients.update"]);
  const nobody = await mkEmail("nobody", "staff");
  const victim = await mkEmail("victim", "manager");
  const [sE, sC, sN, sV] = await Promise.all([login(eE.email, PW), login(eC.email, PW), login(nobody.email, PW), login(victim.email, PW)]);

  try {
    // ---------- reach: update ----------
    let r = await res(call(sE, { action: "update", userId: w1.id, fullName: "Renamed Worker", email: "", phone: w1.phone }));
    ok(r.status === 200, "employees.update renames a worker " + (r.status !== 200 ? JSON.stringify(r.data) : ""));
    ok((await prof(w1.id)).full_name === "Renamed Worker", "profile name changed");
    r = await res(call(sE, { action: "update", userId: victim.id, fullName: "UM victim", email: `um-takeover-${tag}@mock.enen.test`, phone: "" }));
    ok(r.status === 403, "employees.update cannot change a manager's login email (takeover guard)");
    r = await res(call(sE, { action: "update", userId: victim.id, fullName: "UM victim renamed", email: victim.email, phone: "" }));
    ok(r.status === 200, "employees.update can still rename a manager");
    ok((await prof(w1.id)).email === null, "renaming a phone-only worker keeps profile email NULL");

    // ---------- 2026-12-04 review fixes ----------
    // Unchanged non-PK / shared contact phones must not block a rename.
    await svc.from("profiles").update({ phone: "+44 7700 900123" }).eq("id", client.id);
    r = await res(call(sC, { action: "update", userId: client.id, fullName: "UM client renamed", email: client.email, phone: "+44 7700 900123" }));
    ok(r.status === 200, "rename keeps an unchanged non-Pakistani phone " + (r.status !== 200 ? JSON.stringify(r.data) : ""));
    r = await res(call(sC, { action: "update", userId: client.id, fullName: "UM client renamed", email: client.email, phone: "+44 7700 900999" }));
    ok(r.status === 400, "a changed phone is still validated");
    await svc.from("profiles").update({ phone: "+923001112233" }).eq("id", client2.id);
    await svc.from("profiles").update({ phone: "+923001112233" }).eq("id", client.id);
    r = await res(call(sC, { action: "update", userId: client.id, fullName: "UM client shared", email: client.email, phone: "+923001112233" }));
    ok(r.status === 200, "rename keeps an unchanged phone shared with another account");
    await svc.from("profiles").update({ phone: null }).eq("id", client.id);
    await svc.from("profiles").update({ phone: null }).eq("id", client2.id);

    // A removed client's still-valid token cannot place an order.
    const sClient2 = await login(client2.email, PW);
    await svc.from("profiles").update({ deactivated_at: new Date().toISOString() }).eq("id", client2.id);
    const insR = await sClient2.from("orders").insert({ client_id: client2.id, product_summary: "UM removed order", quantity: 1 }).select("id");
    ok(!!insR.error, "removed client cannot insert an order with a live token");
    if (insR.data?.length) await svc.from("orders").delete().in("id", insR.data.map((o) => o.id));
    await svc.from("profiles").update({ deactivated_at: null }).eq("id", client2.id);
    const ins2 = await sClient2.from("orders").insert({ client_id: client2.id, product_summary: "UM live order", quantity: 1 }).select("id");
    ok(!ins2.error, "active client can still insert an order " + (ins2.error?.message ?? ""));
    if (ins2.data?.length) await svc.from("orders").delete().in("id", ins2.data.map((o) => o.id));

    // Service-role checks about a removed user keep their real answer (not NULL).
    await svc.from("profiles").update({ deactivated_at: new Date().toISOString() }).eq("id", victim.id);
    const hr = await svc.rpc("has_role", { _user_id: victim.id, _role: "manager" });
    ok(hr.data === true, "service-role has_role about a removed user returns true, got " + JSON.stringify(hr.data));
    await svc.from("profiles").update({ deactivated_at: null }).eq("id", victim.id);
    r = await res(call(sE, { action: "update", userId: client.id, fullName: "Hack", email: client.email, phone: "" }));
    ok(r.status === 403, "employees.update cannot edit a client");
    r = await res(call(sE, { action: "update", userId: admin.uid, fullName: "Hack", email: "", phone: "" }));
    ok(r.status === 403, "employees.update cannot edit an admin");
    r = await res(call(sE, { action: "update", userId: eE.id, fullName: "Self", email: eE.email, phone: "" }));
    ok(r.status === 403, "cannot edit self through this function");
    r = await res(call(sC, { action: "update", userId: client.id, fullName: "Renamed Client", email: client.email, phone: "0300 1112233" }));
    ok(r.status === 200, "clients.update edits a client " + (r.status !== 200 ? JSON.stringify(r.data) : ""));
    const cp = await prof(client.id);
    ok(cp.full_name === "Renamed Client" && cp.phone === "+923001112233", "client name + contact phone saved");
    r = await res(call(sC, { action: "update", userId: w1.id, fullName: "Hack", email: "", phone: w1.phone }));
    ok(r.status === 403, "clients.update cannot edit a worker");
    r = await res(call(sN, { action: "update", userId: w1.id, fullName: "Hack", email: "", phone: w1.phone }));
    ok(r.status === 403, "staff with no permission cannot edit anyone");

    // ---------- admin edits + validation + sync ----------
    r = await res(call(admin, { action: "update", userId: w1.id, fullName: "Renamed Worker", email: "", phone: "03009990077" }));
    ok(r.status === 200, "admin changes a worker's phone");
    const au = (await svc.auth.admin.getUserById(w1.id)).data.user;
    ok(au.phone === "923009990077" && (await prof(w1.id)).phone === "+923009990077", "worker phone changed in auth and profile");
    r = await res(call(admin, { action: "update", userId: w1.id, fullName: "X", email: "", phone: "12345" }));
    ok(r.status === 400, "bad phone rejected");
    r = await res(call(admin, { action: "update", userId: w1.id, fullName: "X", email: "not-an-email", phone: "03009990077" }));
    ok(r.status === 400, "bad email rejected");
    r = await res(call(admin, { action: "update", userId: w1.id, fullName: "X", email: "", phone: w2.phone }));
    ok(r.status === 409, "duplicate phone gives a clear conflict");
    r = await res(call(admin, { action: "update", userId: client.id, fullName: "Renamed Client", email: client2.email, phone: "" }));
    ok(r.status === 409, "duplicate email gives a clear conflict");
    const newMail = `um-new-${tag}@mock.enen.test`;
    r = await res(call(admin, { action: "update", userId: client.id, fullName: "Renamed Client", email: newMail, phone: "" }));
    ok(r.status === 200 && (await prof(client.id)).email === newMail, "admin changes a client's email; profile follows");
    await svc.auth.admin.updateUserById(client2.id, { email: `um-self-${tag}@mock.enen.test`, email_confirm: true });
    await new Promise((s) => setTimeout(s, 500));
    ok((await prof(client2.id)).email === `um-self-${tag}@mock.enen.test`, "auth email change syncs to profile (trigger)");

    // ---------- browser cannot touch passcodes / deactivation fields ----------
    const codes = await admin.from("owner_action_codes").select("id");
    ok(!codes.error ? (codes.data ?? []).length === 0 : true, "browser reads no owner_action_codes rows (even admin)");
    const ins = await admin.from("owner_action_codes").insert({ purpose: "deactivate_user", target: w1.id, code_hash: "x", requested_by: admin.uid, expires_at: new Date(Date.now() + 6e5).toISOString() });
    ok(!!ins.error, "browser cannot insert owner_action_codes");
    const setDeact = await sE.from("profiles").update({ deactivated_at: new Date().toISOString() }).eq("id", w2.id);
    ok(!(await prof(w2.id)).deactivated_at, "staff cannot set deactivated_at from the browser" + (setDeact.error ? "" : " (silently ignored)"));

    // ---------- deactivate gates ----------
    r = await res(call(sE, { action: "deactivate", userId: w1.id, code: "123456" }));
    ok(r.status === 403, "employees.update cannot deactivate");
    r = await res(call(admin, { action: "deactivate", userId: w1.id, code: "123456" }));
    ok(r.status >= 400 && !(await prof(w1.id)).deactivated_at, "admin without a code cannot deactivate");
    r = await res(call(admin, { action: "deactivate", userId: admin.uid, code: "123456" }));
    ok(r.status === 403, "admin cannot deactivate self");
    // issue a code for w1 and brute force it: 5 wrong guesses lock it
    ok((await issue(admin.uid, "deactivate_user", w1.id, "424242")) === "ok", "code issued");
    for (let i = 0; i < 5; i++) r = await res(call(admin, { action: "deactivate", userId: w1.id, code: "000000" }));
    ok(r.status === 429, "5th wrong code locks");
    r = await res(call(admin, { action: "deactivate", userId: w1.id, code: "424242" }));
    ok(r.status === 429 && !(await prof(w1.id)).deactivated_at, "right code is refused once locked");
    // a code for a different target does not work here
    ok((await issue(admin.uid, "deactivate_user", w2.id, "111222")) === "ok", "second code issued");
    r = await res(call(admin, { action: "deactivate", userId: w1.id, code: "111222" }));
    ok(r.status >= 400 && !(await prof(w1.id)).deactivated_at, "a code for another person is useless");
    ok((await issue(admin.uid, "deactivate_user", victim.id, "987654")) === "ok", "third code issued");
    ok((await issue(admin.uid, "deactivate_user", victim.id, "555555")) === "rate_limited", "4th code in 10 minutes is rate limited");

    // history row to prove it survives removal
    const { data: order } = await svc.from("orders").select("id").limit(1).single();
    const { data: batch } = await svc.from("production_batches").insert({ order_id: order.id, style_number: `VERIFY-UM-${tag}`, total_quantity: 10, size_plan: [{ size: "ALL", qty: 10 }] }).select("id").single();
    const hist = await svc.from("department_entries").insert({ department: "press", batch_id: batch.id, worker_id: w2.id, stage: "start", payload: {}, entered_by: w2.id, work_date: new Date().toISOString().slice(0, 10) }).select("id").single();
    ok(!hist.error, "history row created for worker 2 " + (hist.error?.message ?? ""));

    // ---------- deactivate with a valid code ----------
    r = await res(call(admin, { action: "deactivate", userId: w2.id, code: "111222" }));
    ok(r.status === 200, "valid code deactivates worker 2 " + (r.status !== 200 ? JSON.stringify(r.data) : ""));
    const p2 = await prof(w2.id);
    ok(!!p2.deactivated_at && p2.deactivated_by === admin.uid, "deactivated_at / deactivated_by stamped");
    const banned = (await svc.auth.admin.getUserById(w2.id)).data.user.banned_until;
    ok(!!banned && new Date(banned) > new Date(Date.now() + 365 * 864e5), "login banned (worker cannot sign in)");
    r = await res(call(admin, { action: "deactivate", userId: w2.id, code: "111222" }));
    ok(r.status >= 400, "a code works once");
    const kept = await svc.from("department_entries").select("id, worker_id").eq("id", hist.data.id);
    ok(kept.data?.length === 1, "history rows intact after removal");
    const nm = await svc.from("profiles").select("full_name").eq("id", w2.id).single();
    ok(!!nm.data.full_name, "name still resolvable for history");
    const again = await svc.from("department_entries").insert({ department: "press", batch_id: batch.id, worker_id: w2.id, stage: "start", payload: {}, entered_by: w2.id, work_date: new Date().toISOString().slice(0, 10) });
    ok(!!again.error && /removed/.test(again.error.message), "no new work can be logged for a removed worker");
    const picker = await svc.from("profiles").select("id").in("id", [w1.id, w2.id]).is("deactivated_at", null);
    ok(picker.data?.length === 1 && picker.data[0].id === w1.id, "picker filter hides the removed worker");
    await sE.from("profiles").update({ deactivated_at: null }).eq("id", w2.id);
    ok(!!(await prof(w2.id)).deactivated_at, "staff cannot clear deactivated_at from the browser");

    // a removed email user cannot sign in and loses live sessions
    r = await res(call(admin, { action: "deactivate", userId: victim.id, code: "987654" }));
    ok(r.status === 200, "victim deactivated");
    const relog = await createClient(URL, ANON, { auth: { persistSession: false } }).auth.signInWithPassword({ email: victim.email, password: PW });
    ok(!!relog.error, "removed user cannot sign in: " + (relog.error?.message ?? ""));
    const refreshed = await sV.auth.refreshSession();
    ok(!!refreshed.error || !refreshed.data.session, "removed user's live session cannot refresh");

    // ---------- restore ----------
    r = await res(call(sE, { action: "restore", userId: w2.id }));
    ok(r.status === 403, "employees.update cannot restore");
    r = await res(call(admin, { action: "restore", userId: w2.id }));
    ok(r.status === 200 && !(await prof(w2.id)).deactivated_at, "admin restores worker 2");
    ok(!(await svc.auth.admin.getUserById(w2.id)).data.user.banned_until, "ban lifted on restore");
    r = await res(call(admin, { action: "restore", userId: victim.id }));
    const back = await createClient(URL, ANON, { auth: { persistSession: false } }).auth.signInWithPassword({ email: victim.email, password: PW });
    ok(r.status === 200 && !back.error, "restored user signs in again");

    // owner-passcode: only admin may call it
    const op = await res(sE.functions.invoke("owner-passcode", { body: { action: "request", purpose: "deactivate_user", target: w1.id } }));
    ok(op.status === 403, "non-admin cannot request an owner code");
    // ---------- owner email (needs the settings foundation: app_settings) ----------
    const cur = await svc.from("app_settings").select("owner_email").eq("id", true).maybeSingle();
    if (cur.error || !cur.data) {
      console.log("SKIP owner email checks: app_settings missing on this project");
    } else {
      const original = cur.data.owner_email; realOwner = original;
      // Alerts go to Resend's sink inbox during the run so the real owner is never emailed; restored in finally.
      const sink = "delivered@resend.dev";
      await svc.from("app_settings").update({ owner_email: sink }).eq("id", true);
      const direct = await admin.from("app_settings").update({ owner_email: `um-direct-${tag}@mock.enen.test` }).eq("id", true);
      ok((await svc.from("app_settings").select("owner_email").eq("id", true).single()).data.owner_email === sink, "admin cannot write owner_email from the browser" + (direct.error ? " (rejected)" : " (ignored)"));
      const newOwner = `um-owner-${tag}@mock.enen.test`;
      const conf = (code, as_ = admin) => res(as_.functions.invoke("owner-passcode", { body: { action: "confirm_owner_email", code, new_email: newOwner } }));
      await svc.from("owner_action_codes").delete().eq("requested_by", admin.uid);
      ok((await issue(admin.uid, "change_owner_email", newOwner, "135790")) === "ok", "owner-email code issued");
      r = await conf("000000");
      ok(r.status === 403 && (await svc.from("app_settings").select("owner_email").eq("id", true).single()).data.owner_email === sink, "wrong code does not change owner email");
      r = await conf("135790", sE);
      ok(r.status === 403, "non-admin cannot confirm an owner email change");
      r = await conf("135790");
      ok(r.status === 200 && (await svc.from("app_settings").select("owner_email").eq("id", true).single()).data.owner_email === newOwner, "right code changes owner email");
      r = await conf("135790");
      ok(r.status >= 400, "owner-email code works once");
      await svc.from("app_settings").update({ owner_email: original }).eq("id", true); // restore
    }
    await svc.from("department_entries").delete().eq("batch_id", batch.id);
    await svc.from("production_batches").delete().eq("id", batch.id);
  } finally {
    if (realOwner) await svc.from("app_settings").update({ owner_email: realOwner }).eq("id", true);
    await svc.from("owner_action_codes").delete().eq("requested_by", admin.uid);
    for (const id of made) await svc.auth.admin.deleteUser(id);
  }
})().catch((e) => { console.error("ERROR", e); process.exitCode = 1; });
