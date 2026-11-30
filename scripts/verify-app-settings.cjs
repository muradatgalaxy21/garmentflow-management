// app_settings / branding / admin_accounts (migrations 20261130000000 + 20261130010000) against the TEST project (.env.staging).
// Checks that only an admin can read or change org settings, that owner_email can never change from a browser session,
// that toggles gate the new-RFQ alert, and that only admins write to the branding bucket.
// Restores every value it touches and removes its throwaway rows. Run: node scripts/verify-app-settings.cjs
const proj = require("path").resolve(__dirname, "..");
const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const envFile = fs.existsSync(proj + "/.env.staging") ? proj + "/.env.staging" : require("path").resolve(proj, "../../../.env.staging");
const env = Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }));
const URL = env.STAGING_SUPABASE_URL, ANON = env.STAGING_SUPABASE_ANON_KEY;
const svc = createClient(URL, env.STAGING_SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
async function as(who) {
  const c = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: `${who}@mock.enen.test`, password: env.MOCK_PASSWORD });
  if (error) throw new Error(who + ": " + error.message);
  return c;
}
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

(async () => {
  const [admin, staff, viewer] = await Promise.all([as("admin"), as("staff"), as("viewer")]);
  const { data: before } = await svc.from("app_settings").select("*").eq("id", true).single();
  const rfqIds = [];
  try {
    // 1. Non-admins (staff has most permissions) see and change nothing.
    for (const [who, c] of [["staff", staff], ["viewer", viewer]]) {
      const r = await c.from("app_settings").select("*");
      ok(!r.error && r.data.length === 0, `${who} cannot read app_settings`);
      const u = await c.from("app_settings").update({ company_name: "HACKED" }).eq("id", true).select();
      ok((u.data ?? []).length === 0, `${who} cannot update app_settings`);
      const a = await c.rpc("admin_accounts");
      ok(!a.error && a.data.length === 0, `${who} gets no admin accounts list`);
      const up = await c.storage.from("branding").upload(`verify-${who}.png`, png, { contentType: "image/png" });
      ok(!!up.error, `${who} cannot upload to branding`);
      const p = await c.rpc("public_app_settings");
      ok(!p.error && p.data.length === 1 && !("owner_email" in p.data[0]), `${who} reads only the public subset`);
    }
    // 2. Admin edits, but owner_email is immutable from the browser.
    const u = await admin.from("app_settings").update({ owner_email: "evil@example.com", company_name: "Verify Co" }).eq("id", true).select().single();
    ok(!u.error && u.data.company_name === "Verify Co", "admin updates company_name");
    ok(u.data.owner_email === before.owner_email, "admin cannot change owner_email");
    const bad = await admin.from("app_settings").update({ client_code_expiry_days: 400 }).eq("id", true);
    ok(!!bad.error, "expiry outside 1-90 rejected");
    const del = await admin.from("app_settings").delete().eq("id", true).select();
    ok((del.data ?? []).length === 0, "admin cannot delete the settings row");
    // 3. Admin accounts list, logo upload, low-stock default.
    const al = await admin.rpc("admin_accounts");
    ok(!al.error && al.data.some((a) => a.email === "admin@mock.enen.test"), "admin sees the admin accounts list");
    const up = await admin.storage.from("branding").upload("verify-admin.png", png, { contentType: "image/png" });
    ok(!up.error, "admin uploads a logo" + (up.error ? ": " + up.error.message : ""));
    const pub = admin.storage.from("branding").getPublicUrl("verify-admin.png").data.publicUrl;
    ok((await fetch(pub)).ok, "logo is publicly readable");
    const big = await admin.storage.from("branding").upload("verify-big.png", Buffer.alloc(1024 * 1024 + 1), { contentType: "image/png" });
    ok(!!big.error, "logo over 1 MB rejected");
    const svg = await admin.storage.from("branding").upload("verify.gif", png, { contentType: "image/gif" });
    ok(!!svg.error, "non png/jpg/svg rejected");
    await admin.from("app_settings").update({ low_stock_default: 25 }).eq("id", true);
    const ls = await staff.rpc("low_stock_default");
    ok(!ls.error && Number(ls.data) === 25, "staff reads the low-stock default through the RPC");
    // 4. Toggle gates the new-RFQ alert.
    const mk = async (company) => { const r = await svc.from("rfqs").insert({ name: "verify", email: "v@example.com", message: "verify", company }).select("id").single(); rfqIds.push(r.data.id); };
    const count = async (company) => (await svc.from("user_notifications").select("id", { count: "exact", head: true }).eq("title", `New RFQ from ${company}`)).count;
    await admin.from("app_settings").update({ notify_new_rfq: true }).eq("id", true);
    await mk("VerifyOn");
    ok((await count("VerifyOn")) > 0, "new RFQ alert sent when toggle is on");
    await admin.from("app_settings").update({ notify_new_rfq: false }).eq("id", true);
    await mk("VerifyOff");
    ok((await count("VerifyOff")) === 0, "new RFQ alert skipped when toggle is off");
  } finally {
    await svc.from("rfqs").delete().in("id", rfqIds);
    await svc.from("user_notifications").delete().in("title", ["New RFQ from VerifyOn", "New RFQ from VerifyOff"]);
    await svc.storage.from("branding").remove(["verify-admin.png", "verify-staff.png", "verify-viewer.png"]);
    const { updated_at, updated_by, ...restore } = before;
    await svc.from("app_settings").update(restore).eq("id", true);
  }
})().catch((e) => { console.error(e); process.exit(1); });
