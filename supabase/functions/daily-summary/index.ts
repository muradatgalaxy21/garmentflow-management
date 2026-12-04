// ---------------------------------------------------------------
// Daily Summary Edge Function
//
// Compiles all batch_tracking activity for the current day and
// returns a structured summary. Designed to be:
//   1. Triggered manually via admin button (current free tier)
//   2. Triggered via external cron service (e.g. GitHub Actions)
//   3. Triggered via pg_cron (when upgrading to Supabase Pro)
//
// To deploy: supabase functions deploy daily-summary
// To invoke manually:
//   curl -X POST https://<project>.supabase.co/functions/v1/daily-summary \
//     -H "Authorization: Bearer <admin-jwt>"
// ---------------------------------------------------------------

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendEmail } from "../_shared/email.ts";
import { emailFooter, escapeHtml, loadOrgSettings } from "../_shared/app-settings.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // 1. Initialize Supabase client with service role key
    //    for full database access (bypasses RLS)
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Verify the caller may see batch data before returning production data.
    const authHeader = req.headers.get("Authorization") ?? "";
    const callerClient = createClient(supabaseUrl, serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
    } = await callerClient.auth.getUser();
    if (!caller) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    // Factory-wide totals: needs Batches > View AND access to every batch
    // (admin/staff). Managers only see assigned batches, so they're excluded.
    const [{ data: allowed }, { data: callerRoles }] = await Promise.all([
      supabase.rpc("has_any_permission", { _user_id: caller.id, _permissions: ["batches.view"] }),
      supabase.from("user_roles").select("role").eq("user_id", caller.id),
    ]);
    const roles = (callerRoles ?? []).map((r) => r.role);
    if (!allowed || !(roles.includes("admin") || roles.includes("staff"))) {
      return new Response(JSON.stringify({ error: "Not authorized" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // {send:true} (Settings > Organization > Notifications "Send now"): admin only, and only
    // when the daily summary is switched on with at least one recipient.
    const wantsSend = (await req.json().catch(() => null))?.send === true;
    const org = await loadOrgSettings(supabase);
    if (wantsSend) {
      const refuse = !roles.includes("admin")
        ? "Only an admin can send the summary email."
        : !org.daily_summary_enabled
        ? "The daily summary email is switched off in Settings."
        : org.daily_summary_recipients.length === 0
        ? "Add at least one recipient in Settings first."
        : null;
      if (refuse) {
        return new Response(JSON.stringify({ error: refuse }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // 2. Calculate today's date range (UTC)
    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setUTCHours(23, 59, 59, 999);

    // 3. Fetch all tracking entries for today
    const { data: tracking, error: trackingError } = await supabase
      .from("batch_tracking")
      .select("id, batch_id, phase_id, quantity_completed, quantity_wasted, created_at")
      .gte("created_at", todayStart.toISOString())
      .lte("created_at", todayEnd.toISOString());

    if (trackingError) {
      throw new Error(`Failed to fetch tracking: ${trackingError.message}`);
    }

    // 4. Calculate summary statistics
    const totalEntries = tracking?.length ?? 0;
    const totalCompleted = (tracking ?? []).reduce(
      (sum, t) => sum + (t.quantity_completed ?? 0), 0
    );
    const totalWasted = (tracking ?? []).reduce(
      (sum, t) => sum + (t.quantity_wasted ?? 0), 0
    );
    const uniqueBatches = new Set((tracking ?? []).map((t) => t.batch_id)).size;

    // 5. Fetch completed batches today
    const { count: completedBatches } = await supabase
      .from("production_batches")
      .select("id", { count: "exact", head: true })
      .eq("status", "completed")
      .gte("updated_at", todayStart.toISOString());

    // 6. Fetch phase names for breakdown
    const { data: phases } = await supabase
      .from("production_phases")
      .select("id, name")
      .order("sequence_order");

    const phaseMap = new Map((phases ?? []).map((p) => [p.id, p.name]));

    // 7. Per-phase breakdown
    const phaseBreakdown: Record<string, { completed: number; wasted: number; entries: number }> = {};
    for (const entry of tracking ?? []) {
      const phaseName = phaseMap.get(entry.phase_id) ?? "Unknown";
      if (!phaseBreakdown[phaseName]) {
        phaseBreakdown[phaseName] = { completed: 0, wasted: 0, entries: 0 };
      }
      phaseBreakdown[phaseName].completed += entry.quantity_completed ?? 0;
      phaseBreakdown[phaseName].wasted += entry.quantity_wasted ?? 0;
      phaseBreakdown[phaseName].entries += 1;
    }

    const summary = {
      date: todayStart.toISOString().split("T")[0],
      totalEntries,
      totalPiecesCompleted: totalCompleted,
      totalPiecesWasted: totalWasted,
      wastePercentage: totalCompleted > 0
        ? ((totalWasted / totalCompleted) * 100).toFixed(2) + "%"
        : "0%",
      uniqueBatchesWorkedOn: uniqueBatches,
      batchesCompletedToday: completedBatches ?? 0,
      phaseBreakdown,
    };

    // 8. Optionally email it, then return the summary as JSON
    let emailed = 0;
    let emailSent = false;
    if (wantsSend) {
      const rows = Object.entries(phaseBreakdown)
        .map(([p, v]) => `<tr><td>${escapeHtml(p)}</td><td>${v.completed}</td><td>${v.wasted}</td><td>${v.entries}</td></tr>`)
        .join("");
      const html =
        `<h2>${escapeHtml(org.company_name)} — daily summary ${summary.date}</h2>` +
        `<p>Pieces completed: <b>${summary.totalPiecesCompleted}</b> · wasted: <b>${summary.totalPiecesWasted}</b> (${summary.wastePercentage})<br>` +
        `Batches worked on: <b>${summary.uniqueBatchesWorkedOn}</b> · batches completed today: <b>${summary.batchesCompletedToday}</b> · entries: <b>${summary.totalEntries}</b></p>` +
        (rows
          ? `<table cellpadding="6" border="1" style="border-collapse:collapse"><tr><th>Department</th><th>Completed</th><th>Wasted</th><th>Entries</th></tr>${rows}</table>`
          : "<p>No work was logged today.</p>") +
        emailFooter(org.company_name);
      for (const to of org.daily_summary_recipients) {
        const r = await sendEmail(to, `[${org.company_name}] Daily summary ${summary.date}`, html);
        if (r.sent) emailed += 1;
        emailSent = r.sent || emailSent;
      }
    }
    return new Response(JSON.stringify(wantsSend ? { ...summary, emailed, emailSent } : summary, null, 2), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
