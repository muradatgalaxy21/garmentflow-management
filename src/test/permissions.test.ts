import { describe, it, expect } from "vitest";
import { hasPermission, type Permission } from "@/lib/permissions";
import { canEditContact, canRemoveUser } from "@/lib/userReach";

// Must match SQL has_any_permission() in 20261124010000_permission_catalogue_v3.sql.
describe("hasPermission", () => {
  it("admin passes everything", () => {
    expect(hasPermission(true, [], "finance_purchases.approve")).toBe(true);
  });
  it("any action implies view of the same section only", () => {
    expect(hasPermission(false, ["batches.update"], "batches.view")).toBe(true);
    expect(hasPermission(false, ["batches.update"], "batches.delete")).toBe(false);
    expect(hasPermission(false, ["batches.update"], "pipeline.view")).toBe(false);
  });
  it("finance / inbox group aliases match any area", () => {
    expect(hasPermission(false, ["finance_expenses.create"], "finance.view")).toBe(true);
    expect(hasPermission(false, ["finance_expenses.create"], "finance.create")).toBe(true);
    expect(hasPermission(false, ["finance_expenses.create"], "finance_purchases.view")).toBe(false);
    expect(hasPermission(false, ["inbox_clients.view"], "inbox.view")).toBe(true);
    expect(hasPermission(false, ["inbox_clients.view"], "inbox_workers.view")).toBe(false);
  });
});

// Reach table in plans/04e-user-management.md; the real guard is supabase/functions/admin-manage-user.
describe("user management reach", () => {
  const as = (isAdmin: boolean, granted: string[]) => ({ isAdmin, can: (p: Permission) => hasPermission(isAdmin, granted, p), callerId: "me" });
  const target = (roles: string[], id = "them") => ({ targetId: id, targetRoles: roles });

  it("admin edits workers, staff, managers and clients, but never admins or self", () => {
    for (const r of ["worker", "staff", "manager", "client"]) expect(canEditContact({ ...as(true, []), ...target([r]) })).toBe(true);
    expect(canEditContact({ ...as(true, []), ...target(["admin"]) })).toBe(false);
    expect(canEditContact({ ...as(true, []), ...target(["worker"], "me") })).toBe(false);
  });
  it("employees.update reaches workers/staff/managers only", () => {
    const c = as(false, ["employees.update"]);
    for (const r of ["worker", "staff", "manager"]) expect(canEditContact({ ...c, ...target([r]) })).toBe(true);
    expect(canEditContact({ ...c, ...target(["client"]) })).toBe(false);
    expect(canEditContact({ ...c, ...target(["admin"]) })).toBe(false);
    expect(canEditContact({ ...c, ...target(["worker"], "me") })).toBe(false);
  });
  it("clients.update reaches clients only", () => {
    const c = as(false, ["clients.update"]);
    expect(canEditContact({ ...c, ...target(["client"]) })).toBe(true);
    expect(canEditContact({ ...c, ...target(["worker"]) })).toBe(false);
  });
  it("a view-only permission edits nobody", () => {
    expect(canEditContact({ ...as(false, ["employees.view", "clients.view"]), ...target(["worker"]) })).toBe(false);
    expect(canEditContact({ ...as(false, []), ...target(["client"]) })).toBe(false);
  });
  it("only an admin removes accounts, never self or another admin", () => {
    expect(canRemoveUser({ isAdmin: true, callerId: "me", ...target(["worker"]) })).toBe(true);
    expect(canRemoveUser({ isAdmin: true, callerId: "me", ...target(["admin"]) })).toBe(false);
    expect(canRemoveUser({ isAdmin: true, callerId: "me", ...target(["worker"], "me") })).toBe(false);
    expect(canRemoveUser({ isAdmin: false, callerId: "me", ...target(["worker"]) })).toBe(false);
  });
});
