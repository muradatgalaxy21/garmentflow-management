// Who may edit / remove whom (mirrors supabase/functions/admin-manage-user, which is the real guard).
// Pure so the reach table in plans/04e-user-management.md is unit-tested.
import type { Permission } from "@/lib/permissions";

export interface ReachInput {
  isAdmin: boolean;
  can: (p: Permission) => boolean;
  callerId: string | undefined;
  targetId: string;
  targetRoles: string[];
}

/** Name / email / phone. Never self, never an admin. */
export function canEditContact({ isAdmin, can, callerId, targetId, targetRoles }: ReachInput): boolean {
  if (targetId === callerId || targetRoles.includes("admin")) return false;
  if (isAdmin) return true;
  return targetRoles.includes("client") ? can("clients.update") : can("employees.update");
}

/** Deactivate / restore: admin only, never self, never another admin. */
export function canRemoveUser({ isAdmin, callerId, targetId, targetRoles }: Omit<ReachInput, "can">): boolean {
  return isAdmin && targetId !== callerId && !targetRoles.includes("admin");
}
