import { describe, expect, it } from "vitest";
import { copyPlan, formatSizes, leftoverSizes, remainingStart, normalizePlan, orderSizes, parseSizeLabels, planTotal, prefillFromPlan, sumSizes, validatePlan } from "@/lib/sizes";

const d = (...p: [string, string][]) => p.map(([size, qty]) => ({ size, qty }));

describe("parseSizeLabels", () => {
  it("trims and drops empties", () => expect(parseSizeLabels("16,18, S ,M,,")).toEqual(["16", "18", "S", "M"]));
  it("empty text", () => expect(parseSizeLabels("  ")).toEqual([]));
});

describe("validatePlan", () => {
  it("accepts a good plan", () => expect(validatePlan(d(["S", "10"], ["M", "20"]))).toBeNull());
  it("refuses empty", () => expect(validatePlan([])).toMatch(/size breakdown/));
  it("refuses duplicate ignoring case", () => expect(validatePlan(d(["xl", "1"], ["XL", "2"]))).toMatch(/repeated/));
  it("refuses 13 char label, accepts 12", () => {
    expect(validatePlan(d(["a".repeat(13), "1"]))).toMatch(/1 to 12/);
    expect(validatePlan(d(["a".repeat(12), "1"]))).toBeNull();
  });
  it("refuses blank label", () => expect(validatePlan(d(["  ", "1"]))).toMatch(/1 to 12/));
  it("refuses qty 0, blank, decimal", () => {
    expect(validatePlan(d(["S", "0"]))).toMatch(/whole number/);
    expect(validatePlan(d(["S", ""]))).toMatch(/whole number/);
    expect(validatePlan(d(["S", "1.5"]))).toMatch(/whole number/);
  });
  it("refuses 31 sizes, accepts 30", () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ size: `s${i}`, qty: "1" }));
    expect(validatePlan(mk(31))).toMatch(/1 to 30/);
    expect(validatePlan(mk(30))).toBeNull();
  });
  it("works on numeric rows too", () => expect(validatePlan(normalizePlan(d(["S", "5"])))).toBeNull());
});

describe("totals and helpers", () => {
  it("paper sheet sums to 100", () => {
    const rows = d(["16", "5"], ["18", "5"], ["20", "5"], ["22", "5"], ["24", "5"], ["26", "5"], ["S", "10"], ["M", "20"], ["L", "20"], ["XL", "10"], ["2XL", "5"], ["3XL", "5"]);
    expect(planTotal(rows)).toBe(100);
  });
  it("planTotal ignores blank/bad qty", () => expect(planTotal(d(["S", ""], ["M", "7"]))).toBe(7));
  it("copyPlan keeps labels and qtys, new objects", () => {
    const a = d(["S", "10"]);
    const b = copyPlan(a);
    expect(b).toEqual(a);
    expect(b[0]).not.toBe(a[0]);
  });
  it("prefill / sum / order / format", () => {
    const plan = [{ size: "S", qty: 10 }, { size: "M", qty: 20 }];
    expect(prefillFromPlan(plan)).toEqual({ S: 10, M: 20 });
    expect(sumSizes({ S: 3, M: 4 })).toBe(7);
    expect(orderSizes(plan, ["XL", "S"])).toEqual(["S", "M", "XL"]);
    expect(formatSizes({ M: 2, XL: 1, S: 1 }, plan)).toBe("S 1 · M 2 · XL 1");
  });
});

describe("remaining prefill (several workers)", () => {
  const plan = [{ size: "S", qty: 10 }, { size: "M", qty: 20 }];
  const act = (cut: [number, number], rej: [number, number] = [0, 0], packed: [number, number] = [0, 0]) =>
    [{ size: "S", cut: cut[0], rejected: rej[0], packed: packed[0] }, { size: "M", cut: cut[1], rejected: rej[1], packed: packed[1] }];
  it("cutting: plan minus already cut, floor 0", () => {
    expect(remainingStart("cutting", plan, act([4, 25])).start).toEqual({ S: 6, M: 0 });
    expect(remainingStart("cutting", plan, act([0, 0])).start).toEqual({ S: 10, M: 20 });
  });
  it("quality final: rejects 0, completed base = cut - QF completed - QF rejected, floor 0", () => {
    const r = remainingStart("quality_final", plan, act([10, 20]), { completed: 18, wasted: 2 });
    expect(r.start).toEqual({ S: 0, M: 0 });
    expect(r.qfBase).toBe(10);
    expect(remainingStart("quality_final", plan, act([10, 20]), { completed: 40, wasted: 0 }).qfBase).toBe(0);
    expect(remainingStart("quality_final", plan, act([0, 0])).qfBase).toBe(30); // plan total when nothing cut by size
  });
  it("packing: cut - rejected - packed, floor 0; plan qty without cutting data", () => {
    expect(remainingStart("packing", plan, act([10, 20], [1, 2], [3, 30])).start).toEqual({ S: 6, M: 0 });
    expect(remainingStart("packing", plan, act([0, 0])).start).toEqual({ S: 10, M: 20 });
  });
  it("manager entry: later rows get what earlier rows left", () => {
    const start = { S: 6, M: 10 };
    expect(leftoverSizes(start, [])).toEqual({ S: 6, M: 10 });
    expect(leftoverSizes(start, [{ S: 6, M: 10 }])).toEqual({ S: 0, M: 0 });
    expect(leftoverSizes(start, [{ S: 4, M: 0 }, { S: 4, M: 3 }])).toEqual({ S: 0, M: 7 });
  });
});
