// ---------------------------------------------------------------
// admin-manage-user: edit name/email/phone, deactivate, restore.
//
// Every check happens here (service role inside); the browser only sends
// the request. Reach (plans/04e-user-management.md):
//   admin              edits workers/staff/managers/clients, never other admins or self
//   employees.update   edits workers/staff/managers (not admins, clients, self): name only,
//   clients.update     edits clients: name only (login email/phone are admin only)
//   deactivate/restore admin only; deactivate also needs the owner passcode
// ---------------------------------------------------------------

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { authenticate, checkCode, CODE_ERRORS, corsHeaders, EMAIL_RE, json } from "../_shared/ownerCode.ts";

// 100 years: effectively permanent, lifted by restore.
const BAN = "876000h";

// Same rules as src/lib/phone.ts: Pakistani mobile -> +923XXXXXXXXX.
function normalizePkPhone(raw: string): string | null {
  const local = raw.replace(/[\s-]/g, "").replace(/^\+?92/, "").replace(/^0/, "");
  return /^3\d{9}$/.test(local) ? `+92${local}` : null;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const auth = await authenticate(req);
    if (!auth.ok) return auth.res;
    const { admin, callerId, isAdmin } = auth;

    const body = await req.json().catch(() => ({}));
    const { action, userId } = body as { action?: string; userId?: string };
    if (!["update", "deactivate", "restore"].includes(action ?? "")) return json({ error: "Unknown action" }, 400);
    if (typeof userId !== "string" || !/^[0-9a-f-]{36}$/i.test(userId)) return json({ error: "userId required" }, 400);
    if (userId === callerId) return json({ error: "Use your own account settings to change your details" }, 403);

    const { data: roleRows } = await admin.from("user_roles").select("role").eq("user_id", userId);
    const roles = (roleRows ?? []).map((r) => r.role as string);
    const { data: target } = await admin.auth.admin.getUserById(userId);
    if (!target?.user) return json({ error: "User not found" }, 404);
    if (roles.includes("admin")) return json({ error: "Admin accounts cannot be changed here" }, 403);

    // ---------------- update ----------------
    if (action === "update") {
      const isClient = roles.includes("client");
      const allowed = isAdmin ||
        (isClient
          ? !!(await admin.rpc("has_any_permission", { _user_id: callerId, _permissions: ["clients.update"] })).data
          : !!(await admin.rpc("has_any_permission", { _user_id: callerId, _permissions: ["employees.update"] })).data);
      if (!allowed) return json({ error: "Not authorized" }, 403);

      const { fullName, email, phone } = body as { fullName?: unknown; email?: unknown; phone?: unknown };
      const name = typeof fullName === "string" ? fullName.trim().slice(0, 100).replace(/[\x00-\x1F\x7F]/g, "") : "";
      if (!name) return json({ error: "Name is required" }, 400);

      const au = target.user;
      const authPhone = au.phone ? `+${au.phone.replace(/^\+/, "")}` : null;
      // Phone-only accounts report email as "".
      const curEmail = au.email ? au.email.toLowerCase() : null;
      const { data: prof } = await admin.from("profiles").select("phone").eq("id", userId).maybeSingle();
      const curPhone: string | null = prof?.phone ?? authPhone;

      // The dialog sends back unchanged values too: only a changed email/phone is validated and
      // checked for duplicates, so a rename never fails on an old non-PK or shared number.
      const newEmail = typeof email === "string" && email.trim() ? email.trim().toLowerCase() : null;
      const emailChanged = newEmail !== curEmail;
      if (emailChanged && newEmail && (newEmail.length > 254 || !EMAIL_RE.test(newEmail))) return json({ error: "Enter a valid email address" }, 400);
      const rawPhone = typeof phone === "string" ? phone.trim() : "";
      const phoneChanged = rawPhone !== (curPhone ?? "");
      const newPhone = !rawPhone ? null : phoneChanged ? normalizePkPhone(rawPhone) : curPhone;
      if (phoneChanged && rawPhone && !newPhone) return json({ error: "Enter a valid Pakistani mobile number (03XXXXXXXXX)" }, 400);
      const attrs: Record<string, unknown> = { user_metadata: { ...(au.user_metadata ?? {}), full_name: name } };
      if (emailChanged) {
        // A worker may have no email: clearing is a no-op, adding one is allowed.
        if (!newEmail && au.email) return json({ error: "An email login cannot be left blank" }, 400);
        if (newEmail) { attrs.email = newEmail; attrs.email_confirm = true; }
      }
      // The phone is the login only for phone accounts; for email accounts it is contact info on the profile.
      if (authPhone && newPhone && newPhone !== authPhone) { attrs.phone = newPhone; attrs.phone_confirm = true; }
      if (authPhone && !newPhone) return json({ error: "A phone login cannot be left blank" }, 400);

      // Takeover guard: changing a login email/phone lets the caller reset that account's
      // password or receive its SMS code. Only an admin may do that, for anyone.
      // Non-admins with the edit permission keep name (and contact-only phone) edits.
      if (!isAdmin && (attrs.email || attrs.phone)) {
        return json({ error: "Only an admin can change someone's login email or phone" }, 403);
      }

      // Friendly duplicate check on the profile copy (auth enforces the real rule below).
      if (newEmail && emailChanged) {
        // Escape ILIKE wildcards (_ % \) so this is an exact, case-insensitive match.
        const { data: dup } = await admin.from("profiles").select("id").ilike("email", newEmail.replace(/[\\%_]/g, "\\$&")).neq("id", userId).limit(1);
        if (dup?.length) return json({ error: "That email is already used by another account" }, 409);
      }
      if (newPhone && phoneChanged) {
        const { data: dup } = await admin.from("profiles").select("id").eq("phone", newPhone).neq("id", userId).limit(1);
        if (dup?.length) return json({ error: "That phone number is already used by another account" }, 409);
      }

      const { error: authErr } = await admin.auth.admin.updateUserById(userId, attrs);
      if (authErr) {
        const m = authErr.message.toLowerCase();
        if (m.includes("already") || m.includes("duplicate") || m.includes("exists")) {
          return json({ error: "That email or phone is already used by another account" }, 409);
        }
        return json({ error: authErr.message }, 400);
      }
      // The auth->profile sync trigger copies email/phone; write the rest (and
      // contact-only phones) directly so the profile is right even if nothing synced.
      const { error: profErr } = await admin.from("profiles")
        .update({ full_name: name, email: newEmail ?? curEmail, phone: newPhone ?? (authPhone ? authPhone : null) })
        .eq("id", userId);
      if (profErr) return json({ error: `Login updated but profile failed: ${profErr.message}` }, 500);
      return json({ ok: true });
    }

    // ---------------- deactivate / restore (admin only) ----------------
    if (!isAdmin) return json({ error: "Only an admin can do this" }, 403);

    if (action === "deactivate") {
      const check = await checkCode(admin, "deactivate_user", userId, callerId, (body as { code?: unknown }).code);
      if (check !== "ok") return json({ error: CODE_ERRORS[check] }, check === "locked" ? 429 : 403);

      const { error: banErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: BAN });
      if (banErr) return json({ error: `Could not block login: ${banErr.message}` }, 500);
      const { error } = await admin.rpc("deactivate_user_account", { _target: userId, _by: callerId });
      if (error) {
        await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
        return json({ error: error.message }, 500);
      }
      return json({ ok: true });
    }

    // restore
    const { error: unbanErr } = await admin.auth.admin.updateUserById(userId, { ban_duration: "none" });
    if (unbanErr) return json({ error: unbanErr.message }, 500);
    const { error } = await admin.rpc("restore_user_account", { _target: userId });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
