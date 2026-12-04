// ---------------------------------------------------------------
// Issue Client Code Edge Function
//
// Admin, or clients.create / orders.create permission: generates a one-time client portal access code
// tied to an order (plan.md §7). Email delivery now goes through the
// shared `_shared/email.ts` sender (plan.md §9.2) — still returns the
// code in the response either way, so the admin dialog can show/relay
// it manually as a fallback even once RESEND_API_KEY is configured.
// ---------------------------------------------------------------

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { sendEmail } from "../_shared/email.ts";
import { emailFooter, escapeHtml, loadOrgSettings } from "../_shared/app-settings.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// CSPRNG with rejection sampling — Math.random() is not safe for an access
// code (predictable, guessable). Rejection sampling avoids modulo bias from
// alphabet.length (33) not evenly dividing 256.
function generateCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no O/0/I/1 ambiguity
  const limit = 256 - (256 % alphabet.length);
  let code = "";
  const buf = new Uint8Array(1);
  while (code.length < 8) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) code += alphabet[buf[0] % alphabet.length];
  }
  return code;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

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

    const admin = createClient(supabaseUrl, serviceRoleKey);
    // Admin passes; others need Clients > Add or Orders > Add (plans/01).
    const { data: allowed } = await admin.rpc("has_any_permission", {
      _user_id: caller.id,
      _permissions: ["clients.create", "orders.create"],
    });
    if (!allowed) {
      return new Response(JSON.stringify({ error: "Not authorized" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { orderId, email, expiresInDays } = await req.json();
    if (!email) {
      return new Response(JSON.stringify({ error: "Recipient email is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const org = await loadOrgSettings(admin);
    const days = Number.isFinite(Number(expiresInDays)) && Number(expiresInDays) > 0 ? Number(expiresInDays) : org.client_code_expiry_days;
    const code = generateCode();
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

    const { error: insertError } = await admin.from("client_invite_codes").insert({
      code,
      order_id: orderId ?? null,
      email,
      created_by: caller.id,
      expires_at: expiresAt,
    });
    if (insertError) {
      return new Response(JSON.stringify({ error: insertError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { sent } = await sendEmail(
      email,
      `Your ${org.company_name} portal access code`,
      `<p>Your one-time access code is <strong>${code}</strong>.</p>` +
        `<p>Enter it at the activation page to unlock your client portal. This code expires ${escapeHtml(expiresAt)}.</p>` +
        emailFooter(org.company_name)
    );

    return new Response(JSON.stringify({ ok: true, code, expiresAt, emailSent: sent }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
