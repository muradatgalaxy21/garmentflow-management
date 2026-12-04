// Per-size tracking, sessions 1 and 3 (migrations 20261205000000, 20261205010000) against the TEST project (.env.staging).
// Throwaway batches via service role (RLS bypassed; triggers still fire), admin client for pause RPCs.
// Run: node scripts/verify-size-tracking.cjs
const proj = require("path").resolve(__dirname, "..");
const { createClient } = require("@supabase/supabase-js");
const fs = require("fs");
const envFile = fs.existsSync(proj + "/.env.staging") ? proj + "/.env.staging" : require("path").resolve(proj, "../../../.env.staging");
const env = Object.fromEntries(fs.readFileSync(envFile, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; }));
const URL = env.STAGING_SUPABASE_URL, ANON = env.STAGING_SUPABASE_ANON_KEY;
if (!/sngupbpnojvvgvqarcgc/.test(URL)) throw new Error("Not the Test project: " + URL);
const svc = createClient(URL, env.STAGING_SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const ok = (cond, msg) => { console.log((cond ? "PASS " : "FAIL ") + msg); if (!cond) process.exitCode = 1; };
const plan = (...a) => a.map(([size, qty]) => ({ size, qty }));
const P100 = plan(["16", 5], ["S", 10], ["M", 20], ["XL", 65]);
const created = [];
const cleanup = async () => { for (const id of created) { await svc.from("worker_inbox_messages").delete().eq("batch_id", id); await svc.from("production_batches").delete().eq("id", id); } };

(async () => {
  const admin = createClient(URL, ANON, { auth: { persistSession: false } });
  const { error: se } = await admin.auth.signInWithPassword({ email: "admin@mock.enen.test", password: env.MOCK_PASSWORD });
  if (se) throw se;
  const { data: order } = await svc.from("orders").select("id").limit(1).single();
  const mk = (extra) => svc.from("production_batches").insert({ order_id: order.id, style_number: `VERIFY-SIZES-${Date.now()}-${created.length}`, total_quantity: 100, size_plan: P100, ...extra }).select("id").single();
  const mkOk = async (extra) => { const r = await mk(extra); if (r.data) created.push(r.data.id); return r; };
  const upd = (id, patch) => svc.from("production_batches").update(patch).eq("id", id);
  const msg = (r) => r.error?.message ?? "";

  try {
    // INSERT rules
    let r = await mk({ size_plan: null });
    ok(!!r.error && /size breakdown/.test(msg(r)), "insert without plan refused");
    r = await mk({ size_plan: plan(["S", 50]) });
    ok(!!r.error && /add up/.test(msg(r)), "sum != total refused");
    r = await mk({ size_plan: plan(["xl", 50], ["XL", 50]) });
    ok(!!r.error && /repeated/.test(msg(r)), "duplicate xl/XL refused");
    r = await mk({ size_plan: plan(["S", 100], ["M", 0]) });
    ok(!!r.error, "qty 0 refused");
    r = await mk({ size_plan: plan(["S", 99.5], ["M", 0.5]) });
    ok(!!r.error, "fractional qty refused");
    r = await mk({ size_plan: plan(["ABCDEFGHIJKLM", 100]) });
    ok(!!r.error, "13-char label refused");
    r = await mk({ size_plan: plan(["  ", 100]) });
    ok(!!r.error, "blank label refused");
    r = await mk({ size_plan: Array.from({ length: 31 }, (_, i) => ({ size: "s" + i, qty: 1 })), total_quantity: 31 });
    ok(!!r.error, "31 sizes refused");
    r = await mk({ size_plan: [] });
    ok(!!r.error, "empty plan refused");
    r = await mk({ size_plan: { S: 100 } });
    ok(!!r.error, "non-array plan refused");
    r = await mkOk({ size_plan: Array.from({ length: 30 }, (_, i) => ({ size: "s" + i, qty: 1 })), total_quantity: 30 });
    ok(!r.error, "30 sizes accepted " + msg(r));
    r = await mkOk({ size_plan: plan([" 16 ", 5], ["S", 10], ["M", 20], ["XL", 65]) });
    ok(!r.error, "sum = total accepted " + msg(r));
    const A = r.data?.id;
    const { data: row } = await svc.from("production_batches").select("size_plan").eq("id", A).single();
    ok(row.size_plan.map((e) => e.size + ":" + e.qty).join() === "16:5,S:10,M:20,XL:65", "labels trimmed, order kept");

    // UPDATE rules
    r = await upd(A, { size_plan: null });
    ok(!!r.error && /cannot be removed/.test(msg(r)), "clearing a plan refused");
    r = await upd(A, { total_quantity: 101 });
    ok(!!r.error && /add up/.test(msg(r)), "total change alone (sum mismatch) refused");
    r = await upd(A, { size_plan: plan(["16", 5], ["S", 10], ["M", 20], ["XL", 70]), total_quantity: 105 });
    ok(!r.error, "plan + total edited together while in progress " + msg(r));
    r = await upd(A, { style_number: "VERIFY-SIZES-RENAMED" });
    ok(!r.error, "unrelated update unaffected " + msg(r));

    // Pack ratio
    r = await svc.from("batch_pack_ratios").insert({ batch_id: A, ratio: { "2XL": 6 } });
    ok(!!r.error && /not one of/.test(msg(r)), "pack ratio with non-plan label refused");
    r = await svc.from("batch_pack_ratios").insert({ batch_id: A, ratio: { xl: 6, s: 2 } });
    ok(!r.error, "pack ratio with plan labels (other case) accepted " + msg(r));
    const { data: pr } = await svc.from("batch_pack_ratios").select("ratio").eq("batch_id", A).single();
    ok(pr?.ratio?.XL === 6 && pr?.ratio?.S === 2 && !("xl" in pr.ratio), "ratio stored in the plan's spelling");
    r = await svc.from("batch_pack_ratios").update({ ratio: { Q: 1 } }).eq("batch_id", A);
    ok(!!r.error, "pack ratio update with non-plan label refused");
    r = await upd(A, { size_plan: plan(["16", 5], ["S", 10], ["M", 20], ["L", 70]) });
    ok(!!r.error && /Pack Ratio/.test(msg(r)), "removing a plan label used by the pack ratio refused");
    r = await upd(A, { size_plan: plan(["16", 5], ["S", 10], ["m", 20], ["xl", 70]) });
    ok(!r.error, "relabel in other case keeps the ratio valid " + msg(r));

    // Legacy batch (no plan) already on the database: unaffected. New ones cannot be created.
    const { data: legacy } = await svc.from("production_batches").select("id,total_quantity").is("size_plan", null).limit(1);
    if (legacy?.length) {
      const L = legacy[0];
      r = await upd(L.id, { total_quantity: L.total_quantity });
      ok(!r.error, "legacy batch (no plan) update unaffected " + msg(r));
      const lr = await svc.from("batch_pack_ratios").select("batch_id").eq("batch_id", L.id).maybeSingle();
      if (!lr.data) {
        r = await svc.from("batch_pack_ratios").insert({ batch_id: L.id, ratio: { anything: 3 } });
        ok(!r.error, "legacy batch pack ratio is free text " + msg(r));
        await svc.from("batch_pack_ratios").delete().eq("batch_id", L.id);
      }
    } else console.log("SKIP legacy batch checks (no plan-less batch on Test)");

    // Pause
    r = await admin.rpc("set_batch_paused", { _batch_id: A, _paused: true, _reason: "verify" });
    ok(!r.error, "pause works on a batch with a plan " + msg(r));
    r = await upd(A, { size_plan: plan(["16", 5], ["S", 10], ["m", 20], ["xl", 70]), total_quantity: 105 });
    ok(!r.error, "same-value update while paused is a no-op " + msg(r));
    r = await upd(A, { size_plan: plan(["16", 5], ["S", 10], ["m", 25], ["xl", 70]), total_quantity: 110 });
    ok(!!r.error && /in progress/.test(msg(r)), "plan edit while paused refused");
    r = await admin.rpc("set_batch_paused", { _batch_id: A, _paused: false });
    ok(!r.error, "resume works " + msg(r));
    r = await upd(A, { size_plan: plan(["16", 5], ["S", 10], ["m", 25], ["xl", 70]), total_quantity: 110 });
    ok(!r.error, "plan edit after resume works " + msg(r));

    // Completed / cancelled: status-only updates work, plan edits refused
    r = await upd(A, { status: "completed" });
    ok(!r.error, "status-only update to completed works " + msg(r));
    r = await upd(A, { size_plan: plan(["16", 5], ["S", 10], ["m", 30], ["xl", 70]), total_quantity: 115 });
    ok(!!r.error && /in progress/.test(msg(r)), "plan edit on completed batch refused");
    r = await upd(A, { status: "in_progress" });
    ok(!r.error, "status-only update back to in_progress works " + msg(r));
    r = await upd(A, { status: "cancelled" });
    ok(!r.error, "status-only update to cancelled works " + msg(r));
    r = await upd(A, { total_quantity: 200 });
    ok(!!r.error, "total edit on cancelled batch refused");

    // ---------- Session 3: entry size validation + batch_size_actuals ----------
    const { data: wr } = await svc.from("user_roles").select("user_id").eq("role", "worker").limit(1);
    const W = wr[0].user_id;
    const manager = createClient(URL, ANON, { auth: { persistSession: false } });
    await manager.auth.signInWithPassword({ email: "manager@mock.enen.test", password: env.MOCK_PASSWORD });
    const { data: wl } = await svc.auth.admin.listUsers({ perPage: 1000 });
    const wu = wl.users.find((u) => u.phone === "923000000011");
    await svc.auth.admin.updateUserById(wu.id, { password: env.MOCK_PASSWORD });
    const worker = createClient(URL, ANON, { auth: { persistSession: false } });
    const { data: wsess, error: wse } = await worker.auth.signInWithPassword({ phone: "+923000000011", password: env.MOCK_PASSWORD });
    if (wse) throw wse;
    const client = createClient(URL, ANON, { auth: { persistSession: false } });
    const { error: cse } = await client.auth.signInWithPassword({ email: "client1@mock.enen.test", password: env.MOCK_PASSWORD });
    const ent = (batch, department, stage, payload) => svc.from("department_entries")
      .insert({ batch_id: batch, department, stage, worker_id: W, payload }).select("id").single();
    const SZ = (a, b, c, d) => ({ "16": a, S: b, M: c, XL: d }); // labels of P100
    const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);
    const off = { office_entry: true };

    r = await mkOk({});
    const C = r.data.id;
    // START rows and non-size departments
    r = await ent(C, "cutting", "start", {});
    ok(!r.error, "START row without sizes accepted " + msg(r));
    r = await ent(C, "cutting", "start", { sizes_completed: SZ(1, 1, 1, 1) });
    ok(!!r.error && /end of Cutting/.test(msg(r)), "sizes_* on a START row refused");
    r = await ent(C, "stitching", "end", { quantity_completed: 4, sizes_completed: SZ(1, 1, 1, 1) });
    ok(!!r.error && /end of Cutting/.test(msg(r)), "sizes_* on a non-size department refused");
    r = await ent(C, "stitching", "end", { quantity_completed: 4 });
    ok(!r.error, "non-size department END without sizes accepted " + msg(r));
    // Worker END, cutting
    r = await ent(C, "cutting", "end", { quantity_completed: 100, quantity_wasted: 0 });
    ok(!!r.error && /Enter pieces by size/.test(msg(r)), "worker cutting END without sizes refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 100, sizes_completed: SZ(5, 10, 20, 64) });
    ok(!!r.error && /add up/.test(msg(r)), "cutting sizes sum mismatch refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 101, sizes_completed: { ...SZ(5, 10, 20, 65), "2XL": 1 } });
    ok(!!r.error && /not in this batch/.test(msg(r)), "unknown label refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 100, sizes_completed: { "16": 5, S: 10, M: 20, xl: 65 } });
    ok(!!r.error && /not in this batch/.test(msg(r)), "label in other case (not the exact plan label) refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 100, sizes_completed: SZ(-1, 16, 20, 65) });
    ok(!!r.error && /whole number/.test(msg(r)), "negative value refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 100, sizes_completed: SZ(5.5, 9.5, 20, 65) });
    ok(!!r.error && /whole number/.test(msg(r)), "fractional value refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 100, sizes_completed: SZ("5", 10, 20, 65) });
    ok(!!r.error, "string value refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 100, sizes_wasted: SZ(5, 10, 20, 65) });
    ok(!!r.error, "sizes_wasted on cutting refused");
    r = await ent(C, "cutting", "end", { quantity_completed: 100, quantity_wasted: 2, sizes_completed: SZ(5, 10, 20, 65) });
    ok(!r.error, "cutting matching sum accepted " + msg(r));
    const cutId = r.data?.id;
    r = await ent(C, "cutting", "end", { quantity_completed: 21, sizes_completed: SZ(21, 0, 0, 0) });
    ok(!r.error, "over-plan count (21 of 5) and zeros accepted " + msg(r));
    // Quality final
    r = await ent(C, "quality_final", "end", { quantity_completed: 90, quantity_wasted: 3 });
    ok(!!r.error && /Enter pieces by size/.test(msg(r)), "QF END without sizes_wasted refused");
    r = await ent(C, "quality_final", "end", { quantity_completed: 90, quantity_wasted: 3, sizes_wasted: SZ(1, 1, 0, 0) });
    ok(!!r.error && /add up/.test(msg(r)), "QF sizes_wasted vs quantity_wasted mismatch refused");
    r = await ent(C, "quality_final", "end", { quantity_completed: 90, quantity_wasted: 3, sizes_completed: SZ(1, 1, 1, 0) });
    ok(!!r.error, "sizes_completed on QF refused");
    r = await ent(C, "quality_final", "end", { quantity_completed: 90, quantity_wasted: 3, sizes_wasted: SZ(1, 1, 0, 1) });
    ok(!r.error, "QF sizes_wasted = quantity_wasted accepted " + msg(r));
    r = await ent(C, "quality_final", "end", { quantity_completed: 50, quantity_wasted: 0, sizes_wasted: {} });
    ok(!r.error, "QF empty {} accepted for 'none rejected' " + msg(r));
    // Packing
    r = await ent(C, "packing", "end", { quantity_completed: 10 });
    ok(!!r.error && /Enter pieces by size/.test(msg(r)), "packing END without sizes refused");
    r = await ent(C, "packing", "end", { quantity_completed: 10, sizes_completed: SZ(5, 5, 0, 0) });
    ok(!r.error, "packing sized END accepted " + msg(r));
    // Real worker session (RLS)
    r = await worker.from("department_entries").insert({ batch_id: C, department: "packing", stage: "end", worker_id: wsess.user.id, payload: { quantity_completed: 4 } });
    ok(!!r.error, "worker (RLS) packing END without sizes refused");
    r = await worker.from("department_entries").insert({ batch_id: C, department: "packing", stage: "end", worker_id: wsess.user.id, payload: { quantity_completed: 4, sizes_completed: SZ(0, 0, 4, 0) } });
    ok(!r.error, "worker (RLS) packing sized END accepted " + msg(r));

    // Office rows (payload.office_entry = true): QF/Packing need sizes, Cutting may omit and may not give them
    r = await ent(C, "quality_final", "end", { ...off, quantity_completed: 9, quantity_wasted: 2, sizes_wasted: SZ(0, 0, 2, 0) });
    ok(!r.error, "office QF row with sizes accepted " + msg(r));
    const offQf = r.data?.id;
    r = await ent(C, "quality_final", "end", { ...off, quantity_completed: 9, quantity_wasted: 2 });
    ok(!!r.error && /Enter pieces by size/.test(msg(r)), "office QF row without sizes refused");
    r = await ent(C, "packing", "end", { ...off, quantity_completed: 6, sizes_completed: SZ(0, 0, 0, 5) });
    ok(!!r.error && /add up/.test(msg(r)), "office packing wrong sum refused");
    r = await ent(C, "packing", "end", { ...off, quantity_completed: 5, sizes_completed: SZ(0, 0, 0, 5) });
    ok(!r.error, "office packing row with sizes accepted " + msg(r));
    const offPk = r.data?.id;
    r = await ent(C, "packing", "end", { ...off, quantity_completed: 5 });
    ok(!!r.error && /Enter pieces by size/.test(msg(r)), "office packing row without sizes refused");
    r = await ent(C, "cutting", "end", { ...off, quantity_completed: 30, quantity_wasted: 0 });
    ok(!r.error, "office cutting row without sizes accepted (Unsized) " + msg(r));
    const offCut = r.data?.id;
    r = await ent(C, "cutting", "end", { ...off, quantity_completed: 30, sizes_completed: SZ(30, 0, 0, 0) });
    ok(!!r.error && /panels/.test(msg(r)), "office cutting row with sizes refused");

    // Accept path: the owner's UPDATE adds accepted + total_cost and must not trip the trigger
    r = await admin.from("department_entries").update({ payload: { ...off, quantity_completed: 5, sizes_completed: SZ(0, 0, 0, 5), accepted: true }, total_cost: 12.5 }).eq("id", offPk).select("total_cost").single();
    ok(!r.error && Number(r.data?.total_cost) === 12.5, "accept stamps total_cost on a sized office row " + msg(r));
    r = await admin.from("department_entries").update({ payload: { ...off, quantity_completed: 30, quantity_wasted: 0, accepted: true }, total_cost: 30 }).eq("id", offCut).select("total_cost").single();
    ok(!r.error && Number(r.data?.total_cost) === 30, "accept stamps pay on an unsized office cutting row " + msg(r));
    r = await admin.from("department_entries").update({ payload: { ...off, quantity_completed: 9, quantity_wasted: 2, sizes_wasted: SZ(0, 0, 2, 0), accepted: true } }).eq("id", offQf).select("id").single();
    ok(!r.error, "accept an office QF row " + msg(r));
    r = await admin.from("department_entries").update({ payload: { quantity_completed: 100, quantity_wasted: 2, sizes_completed: SZ(5, 10, 20, 65), accepted: true }, total_cost: 7 }).eq("id", cutId).select("id").single();
    ok(!r.error, "accept a worker END keeps working " + msg(r));
    r = await svc.from("department_entries").update({ payload: { quantity_completed: 99, quantity_wasted: 2, sizes_completed: SZ(5, 10, 20, 65), accepted: true } }).eq("id", cutId);
    ok(!!r.error && /add up/.test(msg(r)), "quantity change that breaks the size sum is refused on UPDATE");
    // Real office RPC + owner accept on a planned batch, Cutting (no sizes): pay unchanged = rate x done
    const { data: phase } = await svc.from("production_phases").select("id").limit(1).single();
    const D = (await mkOk({})).data.id;
    const { data: panel } = await svc.from("batch_phase_panel_rates").insert({ batch_id: D, phase_id: phase.id, label: "Front", rate_per_piece: 2 }).select("id").single();
    await admin.rpc("set_stage_skip", { _batch_id: D, _department: "accessories", _reason: "not_needed", _note: "verify" });
    const today = new Date().toISOString().slice(0, 10);
    r = await manager.rpc("submit_office_entry", { _batch_id: D, _department: "cutting", _work_date: today, _rate_label: "", _finished: false, _notes: "verify", _rows: [{ worker_id: W, completed: 40, wasted: 0, panel_rate_id: panel.id }] });
    ok(!r.error && typeof r.data === "string", "office RPC cutting slip (no sizes) on a planned batch " + msg(r));
    r = await admin.rpc("resolve_office_entry", { _msg_id: r.data, _decision: "accepted", _note: "" });
    ok(!r.error, "owner accepts the office cutting slip " + msg(r));
    const { data: de } = await svc.from("department_entries").select("total_cost,payload").eq("batch_id", D).eq("stage", "end").single();
    ok(Number(de?.total_cost) === 80 && de.payload.accepted === true, "pay still rate x quantity_completed (2 x 40)");

    // Session 6: office RPC passes sizes for Quality Final / Packing on a planned batch
    const E = (await mkOk({})).data.id;
    const { data: seq } = await svc.from("department_sequence").select("department");
    await svc.from("batch_department_status").insert(seq.map((x) => x.department).filter((d) => d !== "quality_final" && d !== "packing").map((d) => ({ batch_id: E, department: d, status: "closed", start_verification_status: "accepted", end_enabled: true })));
    const slip = (dep, rows, fin = false) => manager.rpc("submit_office_entry", { _batch_id: E, _department: dep, _work_date: today, _rate_label: "", _finished: fin, _notes: "verify", _rows: rows });
    r = await slip("quality_final", [{ worker_id: W, completed: 8, wasted: 2 }]);
    ok(!!r.error && /Enter pieces by size/.test(msg(r)), "office RPC QF slip without sizes refused on a planned batch");
    r = await slip("quality_final", [{ worker_id: W, completed: 8, wasted: 2, sizes: SZ(1, 0, 0, 0) }]);
    ok(!!r.error && /add up/.test(msg(r)), "office RPC QF slip with wrong sizes sum refused");
    r = await slip("quality_final", [{ worker_id: W, completed: 8, wasted: 2, sizes: SZ(1, 1, 0, 0) }], true);
    ok(!r.error && typeof r.data === "string", "office RPC QF slip with sizes accepted " + msg(r));
    const qfMsg = r.data;
    const { data: qfe } = await svc.from("department_entries").select("payload").eq("batch_id", E).eq("department", "quality_final").eq("stage", "end").single();
    ok(qfe?.payload?.sizes_wasted?.S === 1 && qfe.payload.sizes_wasted["16"] === 1 && !("sizes_completed" in qfe.payload), "QF sizes stored under sizes_wasted");
    r = await admin.rpc("resolve_office_entry", { _msg_id: qfMsg, _decision: "accepted", _note: "" });
    ok(!r.error, "owner accepts the QF slip " + msg(r));
    r = await slip("packing", [{ worker_id: W, completed: 6, wasted: 0 }]);
    ok(!!r.error && /Enter pieces by size/.test(msg(r)), "office RPC packing slip without sizes refused");
    r = await slip("packing", [{ worker_id: W, completed: 6, wasted: 0, sizes: SZ(2, 2, 2, 1) }]);
    ok(!!r.error && /add up/.test(msg(r)), "office RPC packing wrong sum refused");
    r = await slip("packing", [{ worker_id: W, completed: 6, wasted: 0, sizes: SZ(1, 2, 3, 0) }]);
    ok(!r.error && typeof r.data === "string", "office RPC packing slip with sizes accepted " + msg(r));
    const pkMsg = r.data;
    const { data: pke } = await svc.from("department_entries").select("payload").eq("batch_id", E).eq("department", "packing").eq("stage", "end").single();
    ok(pke?.payload?.sizes_completed?.M === 3 && !("sizes_wasted" in pke.payload), "packing sizes stored under sizes_completed");
    r = await admin.rpc("resolve_office_entry", { _msg_id: pkMsg, _decision: "accepted", _note: "" });
    ok(!r.error, "owner accepts the packing slip " + msg(r));
    const { data: pke2 } = await svc.from("department_entries").select("total_cost,payload").eq("batch_id", E).eq("department", "packing").eq("stage", "end").single();
    ok(pke2.payload.accepted === true && (pke2.payload.rate_per_piece == null ? pke2.total_cost == null : Number(pke2.total_cost) === Number(pke2.payload.rate_per_piece) * 6), "packing pay = rate x done (" + pke2.payload.rate_per_piece + " x 6)");
    r = await manager.rpc("submit_office_entry", { _batch_id: D, _department: "cutting", _work_date: today, _rate_label: "", _finished: false, _notes: "verify", _rows: [{ worker_id: W, completed: 5, wasted: 0, panel_rate_id: panel.id, sizes: SZ(5, 0, 0, 0) }] });
    ok(!r.error, "office RPC cutting slip: sizes are ignored, not stored " + msg(r));
    const { data: ce } = await svc.from("department_entries").select("payload").eq("batch_id", D).eq("department", "cutting").eq("stage", "end").eq("payload->>quantity_completed", "5").single();
    ok(ce && !("sizes_completed" in ce.payload), "cutting office row has no sizes_completed");

    // Legacy batch: today's payloads untouched, sizes refused
    if (legacy?.length) {
      const L = legacy[0].id;
      r = await ent(L, "cutting", "end", { quantity_completed: 5, quantity_wasted: 0 });
      ok(!r.error, "legacy batch END without sizes accepted " + msg(r));
      if (r.data) await svc.from("department_entries").delete().eq("id", r.data.id);
      r = await ent(L, "cutting", "end", { quantity_completed: 5, sizes_completed: { S: 5 } });
      ok(!!r.error && /no size breakdown/.test(msg(r)), "legacy batch refuses sizes_*");
    }

    // batch_size_actuals. Accepted set: cutting 100 (5,10,20,65) + 21 (21,0,0,0); QF 3 (1,1,0,1) + 0 + accepted office 2 (M);
    // packing 10 (5,5,0,0) + worker 4 (M) + accepted office 5 (XL). Office cutting has no sizes.
    const actual = (c, id) => c.rpc("batch_size_actuals", { _batch_id: id });
    r = await actual(worker, C);
    ok(!r.error && r.data.map((x) => x.size).join() === "16,S,M,XL", "actuals as worker: labels in plan order " + msg(r));
    const g = (l) => r.data.find((x) => x.size === l);
    ok(g("16").cut === 26 && g("S").cut === 10 && g("M").cut === 20 && g("XL").cut === 65, "actuals cut per size");
    ok(g("16").rejected === 1 && g("S").rejected === 1 && g("M").rejected === 2 && g("XL").rejected === 1, "actuals rejected per size (accepted office QF included)");
    ok(g("16").packed === 5 && g("S").packed === 5 && g("M").packed === 4 && g("XL").packed === 5, "actuals packed per size (accepted office packing included)");
    await ent(C, "packing", "end", { ...off, quantity_completed: 3, sizes_completed: SZ(3, 0, 0, 0) });
    r = await actual(admin, C);
    ok(!r.error && r.data.find((x) => x.size === "16").packed === 5, "pending (unaccepted) office row excluded from actuals");
    r = await actual(manager, C);
    ok(!r.error && r.data.length === 4, "actuals as manager (batches.view) works " + msg(r));
    if (cse) console.log("SKIP actuals as client (client1@mock.enen.test sign-in failed: " + cse.message + ")");
    else { r = await actual(client, C); ok(!!r.error || (r.data ?? []).length === 0, "actuals as client refused"); }
    r = await createClient(URL, ANON, { auth: { persistSession: false } }).rpc("batch_size_actuals", { _batch_id: C });
    ok(!!r.error, "actuals as anon refused");
    if (legacy?.length) { r = await actual(admin, legacy[0].id); ok(!r.error && r.data.length === 0, "actuals on a plan-less batch is empty"); }

    // Aggregate: per-size sums equal the totals the same row set carries
    const { data: all } = await svc.from("department_entries").select("department,payload").eq("batch_id", C).eq("stage", "end").in("department", ["cutting", "quality_final", "packing"]);
    const inSet = all.filter((e) => !(e.payload.office_entry === true && e.payload.accepted !== true));
    const agg = (dep, sk, tk) => inSet.filter((e) => e.department === dep && e.payload[sk]).reduce((a, e) => ({ s: a.s + sum(e.payload[sk]), t: a.t + (e.payload[tk] ?? 0) }), { s: 0, t: 0 });
    const ac = agg("cutting", "sizes_completed", "quantity_completed"), aq = agg("quality_final", "sizes_wasted", "quantity_wasted"), ap = agg("packing", "sizes_completed", "quantity_completed");
    ok(ac.s === ac.t && aq.s === aq.t && ap.s === ap.t, "aggregate: per-size sums equal quantity totals (cut, rejects, packed)");
    r = await actual(admin, C);
    ok(r.data.reduce((a, x) => a + x.cut, 0) === ac.s && r.data.reduce((a, x) => a + x.rejected, 0) === aq.s && r.data.reduce((a, x) => a + x.packed, 0) === ap.s, "aggregate: actuals RPC totals equal the row totals");

    // ---------- Review fixes (migration 20261205040000) ----------
    // Two workers' END rows in the same department: totals RPC and per-size actuals add up, remaining is computable.
    r = await mkOk({});
    const D2 = r.data.id;
    await ent(D2, "cutting", "end", { quantity_completed: 30, sizes_completed: SZ(5, 5, 10, 10) });
    await ent(D2, "cutting", "end", { quantity_completed: 20, sizes_completed: SZ(0, 5, 10, 5) });
    await ent(D2, "quality_final", "end", { quantity_completed: 40, quantity_wasted: 2, sizes_wasted: SZ(1, 0, 1, 0) });
    await ent(D2, "quality_final", "end", { quantity_completed: 5, quantity_wasted: 1, sizes_wasted: SZ(0, 0, 0, 1) });
    r = await worker.rpc("batch_dept_totals", { _batch_id: D2 });
    const tot = (d) => r.data?.find((x) => x.department === d);
    ok(!r.error && tot("cutting").completed === 50 && tot("cutting").wasted === 0, "totals RPC (worker): two cutting rows summed " + msg(r));
    ok(tot("quality_final").completed === 45 && tot("quality_final").wasted === 3 && tot("packing").completed === 0, "totals RPC: QF completed 45 wasted 3, packing 0");
    r = await actual(worker, D2);
    const gd = (l) => r.data.find((x) => x.size === l);
    ok(gd("16").cut === 5 && gd("S").cut === 10 && gd("M").cut === 20 && gd("XL").cut === 15, "actuals: cut summed across two workers");
    ok(gd("16").cut - gd("16").rejected === 4 && gd("XL").cut - gd("XL").rejected === 14, "remaining (cut - rejected) per size from actuals");
    await ent(D2, "cutting", "end", { quantity_completed: 10, office_entry: true });
    r = await worker.rpc("batch_dept_totals", { _batch_id: D2 });
    ok(r.data?.find((x) => x.department === "cutting").completed === 50, "totals RPC excludes a pending office row");
    r = await client.rpc("batch_dept_totals", { _batch_id: D2 });
    ok(!!cse || !!r.error, "totals RPC as client refused");
    r = await createClient(URL, ANON, { auth: { persistSession: false } }).rpc("batch_dept_totals", { _batch_id: D2 });
    ok(!!r.error, "totals RPC as anon refused");

    // Plan update dropping a label with logged work is refused; keeping all labels (other qty) works
    r = await upd(D2, { size_plan: plan(["16", 5], ["S", 10], ["M", 20], ["2XL", 65]) });
    ok(!!r.error && /already has work logged/.test(msg(r)), "plan update dropping a used label refused " + msg(r));
    r = await upd(D2, { size_plan: plan(["16", 5], ["S", 10], ["m", 20], ["XL", 65]) });
    ok(!!r.error && /already has work logged/.test(msg(r)), "case-only rename of a used label refused " + msg(r));
    r = await upd(D2, { size_plan: plan(["16", 5], ["S", 10], ["M", 25], ["XL", 65], ["2XL", 5]), total_quantity: 110 });
    ok(!r.error, "plan update keeping every used label (qty change, new label) accepted " + msg(r));

    // Case-only rename of a label used by the pack ratio rewrites the ratio keys
    r = await mkOk({});
    const E2 = r.data.id;
    r = await svc.from("batch_pack_ratios").insert({ batch_id: E2, ratio: { XL: 6, S: 2 } });
    ok(!r.error, "ratio seeded " + msg(r));
    r = await upd(E2, { size_plan: plan(["16", 5], ["s", 10], ["M", 20], ["xl", 65]) });
    ok(!r.error, "case rename of ratio labels accepted " + msg(r));
    const { data: pr2 } = await svc.from("batch_pack_ratios").select("ratio").eq("batch_id", E2).single();
    ok(pr2?.ratio?.xl === 6 && pr2?.ratio?.s === 2 && !("XL" in pr2.ratio) && !("S" in pr2.ratio), "ratio keys rewritten to the new spelling " + JSON.stringify(pr2?.ratio));

    // Pause blocks sized inserts; accepting an already filed row still works
    r = await admin.rpc("set_batch_paused", { _batch_id: C, _paused: true, _reason: "verify" });
    r = await ent(C, "packing", "end", { quantity_completed: 1, sizes_completed: SZ(1, 0, 0, 0) });
    ok(!!r.error && /paused/.test(msg(r)), "paused batch refuses a sized END insert");
    r = await admin.from("department_entries").update({ total_cost: 13 }).eq("id", offPk);
    ok(!r.error, "updating an already filed entry still works while paused " + msg(r));
    await admin.rpc("set_batch_paused", { _batch_id: C, _paused: false });
    r = await ent(C, "packing", "end", { quantity_completed: 1, sizes_completed: SZ(1, 0, 0, 0) });
    ok(!r.error, "sized END insert works after resume " + msg(r));
  } finally {
    await cleanup();
  }
  console.log(process.exitCode ? "SOME CHECKS FAILED" : "ALL PASSED");
})().catch(async (e) => { console.error(e); process.exitCode = 1; await cleanup(); });
