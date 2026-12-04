// ---------------------------------------------------------------
// owner-passcode (admin only)
//   request {purpose, target}
//       deactivate_user    target = user id          -> code emailed to app_settings.owner_email
//       change_owner_email target = new email        -> code emailed to the CURRENT owner email
//   confirm_owner_email {code, new_email} -> saves app_settings.owner_email
// Removing an account is confirmed later by admin-manage-user with the same code.
// The code never goes back to the browser, only to the owner's inbox.
// ---------------------------------------------------------------

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { sendEmail } from "../_shared/email.ts";
import {
  authenticate, checkCode, CODE_ERRORS, corsHeaders, EMAIL_RE, escapeHtml, json, newCode,
} from "../_shared/ownerCode.ts";

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const auth = await authenticate(req);
    if (!auth.ok) return auth.res;
    const { admin, callerId, isAdmin } = auth;
    if (!isAdmin) return json({ error: "Only an admin can do this" }, 403);

    const body = await req.json().catch(() => ({}));
    const action = (body as { action?: string }).action;

    const { data: settings, error: setErr } = await admin.from("app_settings").select("owner_email").eq("id", true).maybeSingle();
    if (setErr || !settings?.owner_email) return json({ error: "Owner email is not configured" }, 500);
    const ownerEmail = String(settings.owner_email);

    const { data: me } = await admin.from("profiles").select("full_name, email").eq("id", callerId).maybeSingle();
    const who = `${me?.full_name ?? "An admin"} <${me?.email ?? "no email"}>`;

    // ---------------- request ----------------
    if (action === "request") {
      const { purpose, target: rawTarget } = body as { purpose?: string; target?: string };
      let target = "";
      let what = "";

      if (purpose === "deactivate_user") {
        if (typeof rawTarget !== "string" || !/^[0-9a-f-]{36}$/i.test(rawTarget)) return json({ error: "Target user required" }, 400);
        if (rawTarget === callerId) return json({ error: "You cannot remove your own account" }, 403);
        const { data: isTargetAdmin } = await admin.rpc("has_role", { _user_id: rawTarget, _role: "admin" });
        if (isTargetAdmin) return json({ error: "Admin accounts cannot be removed" }, 403);
        const { data: p } = await admin.from("profiles").select("full_name, email, phone").eq("id", rawTarget).maybeSingle();
        if (!p) return json({ error: "User not found" }, 404);
        target = rawTarget;
        what = `remove the account of ${p.full_name ?? "(no name)"} (${p.email ?? p.phone ?? "no contact"}) — login blocked, history kept`;
      } else if (purpose === "change_owner_email") {
        const e = typeof rawTarget === "string" ? rawTarget.trim().toLowerCase() : "";
        if (!EMAIL_RE.test(e) || e.length > 254) return json({ error: "Enter a valid email address" }, 400);
        if (e === ownerEmail.toLowerCase()) return json({ error: "That is already the owner email" }, 400);
        target = e;
        what = `change the owner email to ${e}`;
      } else {
        return json({ error: "Unknown purpose" }, 400);
      }

      const code = newCode();
      const { data: issued, error: issueErr } = await admin.rpc("issue_owner_code", {
        _purpose: purpose, _target: target, _by: callerId, _code: code,
      });
      if (issueErr) return json({ error: issueErr.message }, 500);
      if (issued === "rate_limited") return json({ error: "Too many code requests. Wait a few minutes." }, 429);

      const { sent } = await sendEmail(
        ownerEmail,
        "En En Garments security code",
        `<p><strong>${escapeHtml(who)}</strong> asked to ${escapeHtml(what)}.</p>
         <p>Security code: <span style="font-size:20px;letter-spacing:2px">${code}</span></p>
         <p>It works once and expires in 10 minutes. If you did not expect this, ignore this email and nothing changes.</p>`,
      );
      return json({ ok: true, sent });
    }

    // ---------------- confirm_owner_email ----------------
    if (action === "confirm_owner_email") {
      const { code, new_email } = body as { code?: unknown; new_email?: unknown };
      const e = typeof new_email === "string" ? new_email.trim().toLowerCase() : "";
      if (!EMAIL_RE.test(e) || e.length > 254) return json({ error: "Enter a valid email address" }, 400);

      const check = await checkCode(admin, "change_owner_email", e, callerId, code);
      if (check !== "ok") return json({ error: CODE_ERRORS[check] }, check === "locked" ? 429 : 403);

      // Service role has no auth.uid(), so guard_app_settings lets owner_email change.
      const { error } = await admin.from("app_settings").update({ owner_email: e, updated_by: callerId }).eq("id", true);
      if (error) return json({ error: error.message }, 500);

      await sendEmail(
        ownerEmail,
        "En En Garments owner email changed",
        `<p>${escapeHtml(who)} changed the owner email to <strong>${escapeHtml(e)}</strong>. Security codes now go there.</p>`,
      );
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
