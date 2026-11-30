// Thin wrappers over the admin-manage-user and owner-passcode edge functions.
// All checks live in the functions; nothing here is a guard.
import { supabase } from "@/integrations/supabase/client";

/** Calls a function and throws the server's own error text on failure. */
async function call<T = unknown>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) {
    let msg = error.message;
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg; } catch { /* keep generic */ }
    throw new Error(msg);
  }
  return data as T;
}

export const updateUserDetails = (userId: string, d: { fullName: string; email: string; phone: string }) =>
  call("admin-manage-user", { action: "update", userId, ...d });
export const deactivateUser = (userId: string, code: string) =>
  call("admin-manage-user", { action: "deactivate", userId, code });
export const restoreUser = (userId: string) => call("admin-manage-user", { action: "restore", userId });
/** Emails a 6-digit code to the owner. `sent` is false when the email service is not configured. */
export const requestOwnerCode = (purpose: "deactivate_user" | "change_owner_email", target: string) =>
  call<{ ok: boolean; sent: boolean }>("owner-passcode", { action: "request", purpose, target });
export const confirmOwnerEmail = (code: string, newEmail: string) =>
  call("owner-passcode", { action: "confirm_owner_email", code, new_email: newEmail });
