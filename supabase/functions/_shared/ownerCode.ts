// Shared bits for the owner-passcode flow (admin-manage-user, owner-passcode).
// Codes are 6 digits, hashed and checked inside Postgres (owner_code_hash,
// consume_owner_code): attempt counting, expiry and single-use are atomic there.

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function newCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 1_000_000).padStart(6, "0");
}

/** Resolves the caller from their JWT; returns the service-role client and whether they are admin. */
export async function authenticate(req: Request): Promise<
  { ok: true; admin: SupabaseClient; callerId: string; isAdmin: boolean } | { ok: false; res: Response }
> {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const admin = createClient(url, key, { auth: { persistSession: false } });
  const { data: { user } } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!user) return { ok: false, res: json({ error: "Not authenticated" }, 401) };
  // A removed account's access token can outlive the ban (up to its expiry): refuse it here.
  const { data: prof, error: profErr } = await admin.from("profiles").select("deactivated_at").eq("id", user.id).maybeSingle();
  // Fail closed: a failed lookup or a missing profile is a denial.
  if (profErr || !prof || prof.deactivated_at) return { ok: false, res: json({ error: "Account removed" }, 403) };
  const { data: isAdmin } = await admin.rpc("has_role", { _user_id: user.id, _role: "admin" });
  return { ok: true, admin, callerId: user.id, isAdmin: !!isAdmin };
}

export type CodeCheck = "ok" | "none" | "invalid" | "locked";

export async function checkCode(
  admin: SupabaseClient, purpose: string, target: string, callerId: string, code: unknown,
): Promise<CodeCheck> {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return "invalid";
  const { data, error } = await admin.rpc("consume_owner_code", {
    _purpose: purpose, _target: target, _by: callerId, _code: code,
  });
  if (error) throw new Error(error.message);
  return data as CodeCheck;
}

export const CODE_ERRORS: Record<Exclude<CodeCheck, "ok">, string> = {
  none: "No active code. Request a new one.",
  invalid: "Wrong code.",
  locked: "Too many wrong codes. Request a new code.",
};
