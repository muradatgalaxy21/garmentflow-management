import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { reconcileSizes, sizesShort, type ReconEntry } from "@/lib/sizeReconcile";

const plan = [{ size: "S", qty: 10 }, { size: "M", qty: 20 }];
const end = (department: string, p: Record<string, unknown>): ReconEntry => ({ department, stage: "end", payload: p });
const cut = (s: number, m: number) => end("cutting", { quantity_completed: s + m, sizes_completed: { S: s, M: m } });
const pack = (s: number, m: number) => end("packing", { quantity_completed: s + m, sizes_completed: { S: s, M: m } });
const closed = (...d: string[]) => d.map((department) => ({ department, status: "closed" }));
const open = (...d: string[]) => d.map((department) => ({ department, status: "open" }));

describe("reconcileSizes", () => {
  it("no entries: zero rows in plan order, no unsized", () => {
    const r = reconcileSizes(plan, [], []);
    expect(r.rows.map((x) => [x.size, x.plan, x.cut, x.packed, x.difference])).toEqual([["S", 10, 0, 0, 10], ["M", 20, 0, 0, 20]]);
    expect(r.unsized).toBeNull();
    expect(r.totals.plan).toBe(30);
    expect(sizesShort(r)).toBe(false);
  });
  it("stages in progress: no colour anywhere", () => {
    const r = reconcileSizes(plan, [cut(5, 5), pack(1, 1)], open("cutting", "packing"));
    expect(r.rows.some((x) => x.cutRed || x.diffRed || x.cutAmber || x.diffAmber)).toBe(false);
    expect(sizesShort(r)).toBe(false);
  });
  it("cutting closed short: red Cut only", () => {
    const r = reconcileSizes(plan, [cut(10, 15)], [...closed("cutting"), ...open("packing")]);
    expect(r.rows.map((x) => x.cutRed)).toEqual([false, true]);
    expect(r.rows.some((x) => x.diffRed)).toBe(false);
    expect(sizesShort(r)).toBe(true);
  });
  it("packing closed short and over", () => {
    const r = reconcileSizes(plan, [pack(8, 22)], closed("packing"));
    expect(r.rows.map((x) => [x.difference, x.diffRed, x.diffAmber])).toEqual([[2, true, false], [-2, false, true]]);
    expect(sizesShort(r)).toBe(true);
  });
  it("Difference = Plan - Packed, several END rows summed, reject from quality_final", () => {
    const r = reconcileSizes(plan, [pack(3, 4), pack(2, 1), end("quality_final", { quantity_wasted: 3, sizes_wasted: { S: 1, M: 2 } })], []);
    expect(r.rows.map((x) => [x.packed, x.difference, x.reject])).toEqual([[5, 5, 1], [5, 15, 2]]);
    expect(r.totals).toMatchObject({ packed: 10, reject: 3, difference: 20 });
  });
  it("extra label after plan edit: plan 0, listed after plan sizes", () => {
    const r = reconcileSizes(plan, [end("packing", { quantity_completed: 4, sizes_completed: { S: 1, XL: 3 } })], closed("packing"));
    expect(r.rows.map((x) => x.size)).toEqual(["S", "M", "XL"]);
    expect(r.rows[2]).toMatchObject({ extra: true, plan: 0, packed: 3, diffAmber: true });
  });
  it("unsized from legacy and accepted office rows", () => {
    const r = reconcileSizes(plan, [
      cut(5, 5),
      end("cutting", { quantity_completed: 7 }),
      end("packing", { office_entry: true, accepted: true, quantity_completed: 6 }),
    ], []);
    expect(r.unsized).toEqual({ cut: 7, reject: 0, packed: 6 });
    expect(r.totals.cut).toBe(17);
  });
  it("pending office rows and START rows are ignored", () => {
    const r = reconcileSizes(plan, [
      end("packing", { office_entry: true, quantity_completed: 9, sizes_completed: { S: 9 } }),
      { department: "packing", stage: "start", payload: { quantity_completed: 5 } },
    ], []);
    expect(r.totals.packed).toBe(0);
    expect(r.unsized).toBeNull();
  });
  it("skipped stage (skip_reason) counts as not closed", () => {
    const r = reconcileSizes(plan, [], [{ department: "cutting", status: "closed", skip_reason: "before_system" }]);
    expect(r.cuttingClosed).toBe(false);
    expect(sizesShort(r)).toBe(false);
  });
  it("unsized cutting: no Cut red or amber and no Sizes short from cut", () => {
    const r = reconcileSizes(plan, [cut(2, 3), end("cutting", { quantity_completed: 25 })], closed("cutting"));
    expect(r.cutUnsized).toBe(true);
    expect(r.rows.some((x) => x.cutRed || x.cutAmber)).toBe(false);
    expect(sizesShort(r)).toBe(false);
  });
  it("unsized packing: no Difference red or amber", () => {
    const r = reconcileSizes(plan, [pack(1, 1), end("packing", { quantity_completed: 28 })], closed("packing"));
    expect(r.packUnsized).toBe(true);
    expect(r.rows.some((x) => x.diffRed || x.diffAmber)).toBe(false);
    expect(sizesShort(r)).toBe(false);
  });
  it("fully sized cutting still goes red when short", () => {
    const r = reconcileSizes(plan, [cut(10, 15)], closed("cutting"));
    expect(r.cutUnsized).toBe(false);
    expect(sizesShort(r)).toBe(true);
  });
});
