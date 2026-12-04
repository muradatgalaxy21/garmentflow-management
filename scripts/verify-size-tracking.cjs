// Per-size tracking, session 1 (migration 20261205000000) against the TEST project (.env.staging).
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
const cleanup = async () => { for (const id of created) await svc.from("production_batches").delete().eq("id", id); };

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
  } finally {
    await cleanup();
  }
  console.log(process.exitCode ? "SOME CHECKS FAILED" : "ALL PASSED");
})().catch(async (e) => { console.error(e); process.exitCode = 1; await cleanup(); });
