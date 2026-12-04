import { describe, it, expect } from "vitest";
import { accessoriesTiming, batchProgress, batchState, matchesDue, stageDays, type DeptRow } from "@/lib/batchState";

const row = (department: string, status: string, start = "accepted", end = "none"): DeptRow =>
  ({ department, status, start_verification_status: start, end_verification_status: end });

describe("batchProgress", () => {
  it("counts closed stages and reports the furthest one; decoration alternatives share a stage", () => {
    const p = batchProgress([row("accessories", "closed"), row("cutting", "closed"), row("printing", "open")]);
    expect(p.done).toBe(2);
    expect(p.total).toBe(11);
    expect(p.current?.key).toBe("decoration");
    expect(p.current?.status).toBe("open");
    expect(p.packingDone).toBe(false);
  });
  it("no rows = not started", () => {
    expect(batchProgress([]).current).toBeNull();
  });
});

describe("batchState", () => {
  const base = { status: "in_progress", rows: [] as DeptRow[], shortfall: false, stalled: false };
  it("stored end states win", () => {
    expect(batchState({ ...base, status: "cancelled", stalled: true }).state).toBe("cancelled");
    expect(batchState({ ...base, status: "completed" }).state).toBe("completed");
  });
  it("paused is never blocked or stalled", () => {
    expect(batchState({ ...base, status: "paused", stalled: true, shortfall: true }))
      .toEqual({ state: "paused", reasons: [] });
  });
  it("packing closed = ready to complete, even if otherwise stalled", () => {
    expect(batchState({ ...base, rows: [row("packing", "closed")], stalled: true }).state).toBe("ready");
  });
  it("collects every blocking reason in order", () => {
    const s = batchState({ ...base, rows: [row("cutting", "open", "accepted", "pending")], shortfall: true, stalled: true });
    expect(s).toEqual({ state: "blocked", reasons: ["approval", "shortfall", "stalled"] });
  });
  it("pending start scan blocks", () => {
    expect(batchState({ ...base, rows: [row("accessories", "open", "pending")] }).reasons).toEqual(["approval"]);
  });
  it("not started vs in progress", () => {
    expect(batchState(base).state).toBe("not_started");
    expect(batchState({ ...base, rows: [row("cutting", "open")] }).state).toBe("in_progress");
  });
});

describe("matchesDue", () => {
  const today = "2026-11-24";
  it("buckets by expected delivery", () => {
    expect(matchesDue("2026-11-20", "overdue", today, false)).toBe(true);
    expect(matchesDue("2026-11-20", "overdue", today, true)).toBe(false); // finished batches aren't overdue
    expect(matchesDue("2026-12-01", "week", today, false)).toBe(true);
    expect(matchesDue("2026-12-02", "week", today, false)).toBe(false);
    expect(matchesDue(null, "none", today, false)).toBe(true);
    expect(matchesDue(null, "overdue", today, false)).toBe(false);
    expect(matchesDue(null, "all", today, false)).toBe(true);
  });
});

describe("accessories timing", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("counts whole days, open stages up to now", () => {
    expect(stageDays(null)).toBeNull();
    expect(stageDays("2026-12-01T10:00:00Z", "2026-12-04T09:00:00Z")).toBe(2);
    expect(stageDays("2026-12-01T10:00:00Z", null, now)).toBe(9);
    expect(stageDays("2026-12-05T10:00:00Z", "2026-12-01T10:00:00Z")).toBe(0);
  });

  it("describes start, fabric and close", () => {
    const open: DeptRow = { ...row("accessories", "open"), opened_at: "2026-12-08T10:00:00Z" };
    expect(accessoriesTiming(open, null, now)).toMatch(/^Started .* · 2 days so far$/);
    const closed: DeptRow = { ...row("accessories", "closed"), opened_at: "2026-12-01T10:00:00Z", closed_at: "2026-12-02T11:00:00Z" };
    expect(accessoriesTiming(closed, "2026-12-01", now)).toMatch(/^Started .* · fabric .* · all in .* · 1 day$/);
    expect(accessoriesTiming({ ...closed, skip_reason: "before_system" }, null, now)).toBe("Done");
    expect(accessoriesTiming(undefined, null, now)).toBe("");
  });
});
