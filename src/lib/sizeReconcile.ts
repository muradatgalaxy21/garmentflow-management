// Per-size reconcile (plans/05-size-tracking.md "Reconcile rules"). Pure; same row set as the existing totals.
import { isPendingOfficeRow } from "@/lib/departmentEntries";
import { orderSizes, type SizeRow } from "@/lib/sizes";

export type ReconEntry = { department: string; stage: string; payload: Record<string, unknown> | null };
export type ReconDeptStatus = { department: string; status: string; skip_reason?: string | null };
export type Dept3 = { cut: number; reject: number; packed: number };

export type ReconRow = Dept3 & {
  size: string; plan: number; difference: number; extra: boolean;
  cutRed: boolean; cutAmber: boolean; diffRed: boolean; diffAmber: boolean;
};
export type ReconResult = {
  rows: ReconRow[];
  /** total minus sized sum per department; null when all zero */
  unsized: Dept3 | null;
  totals: Dept3 & { plan: number; difference: number };
  cuttingClosed: boolean;
  packingClosed: boolean;
  /** some pieces counted in the totals carry no size (office cutting panels, legacy rows) */
  cutUnsized: boolean;
  packUnsized: boolean;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const sizesOf = (p: Record<string, unknown>, key: string): Record<string, number> => {
  const v = p[key];
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number>) : {};
};

/** Closed = batch_department_status row with status "closed" that was not just skipped (skip_reason before_system / not_needed). */
const isClosed = (rows: ReconDeptStatus[], dept: string) =>
  rows.some((r) => r.department === dept && r.status === "closed" && !r.skip_reason);

export function reconcileSizes(plan: SizeRow[], entries: ReconEntry[], deptStatuses: ReconDeptStatus[]): ReconResult {
  const bySize: Record<string, Dept3> = {};
  const total: Dept3 = { cut: 0, reject: 0, packed: 0 };
  const sized: Dept3 = { cut: 0, reject: 0, packed: 0 };
  const slot = (l: string) => (bySize[l] ??= { cut: 0, reject: 0, packed: 0 });

  for (const e of entries) {
    if (e.stage !== "end") continue;
    const p = e.payload ?? {};
    if (isPendingOfficeRow(p)) continue;
    let field: keyof Dept3, totalKey: string, sizeKey: string;
    if (e.department === "cutting") [field, totalKey, sizeKey] = ["cut", "quantity_completed", "sizes_completed"];
    else if (e.department === "quality_final") [field, totalKey, sizeKey] = ["reject", "quantity_wasted", "sizes_wasted"];
    else if (e.department === "packing") [field, totalKey, sizeKey] = ["packed", "quantity_completed", "sizes_completed"];
    else continue;
    total[field] += num(p[totalKey]);
    for (const [l, n] of Object.entries(sizesOf(p, sizeKey))) { slot(l)[field] += num(n); sized[field] += num(n); }
  }

  const cuttingClosed = isClosed(deptStatuses, "cutting");
  const packingClosed = isClosed(deptStatuses, "packing");
  // Unsized pieces make the sized Cut / Packed cells incomplete, so they cannot be called short.
  const cutUnsized = total.cut > sized.cut;
  const packUnsized = total.packed > sized.packed;
  const rows: ReconRow[] = orderSizes(plan, Object.keys(bySize)).map((size) => {
    const a = slot(size);
    const q = plan.find((r) => r.size === size)?.qty ?? 0;
    return {
      size, plan: q, ...a, difference: q - a.packed, extra: !plan.some((r) => r.size === size),
      cutRed: cuttingClosed && !cutUnsized && a.cut < q, cutAmber: cuttingClosed && !cutUnsized && a.cut > q,
      diffRed: packingClosed && !packUnsized && a.packed < q, diffAmber: packingClosed && !packUnsized && a.packed > q,
    };
  });
  const un: Dept3 = { cut: total.cut - sized.cut, reject: total.reject - sized.reject, packed: total.packed - sized.packed };
  const planSum = plan.reduce((s, r) => s + r.qty, 0);
  return {
    rows,
    unsized: un.cut || un.reject || un.packed ? un : null,
    totals: { ...total, plan: planSum, difference: planSum - total.packed },
    cuttingClosed, packingClosed, cutUnsized, packUnsized,
  };
}

/** True when Cutting or Packing is closed and any size is below plan (Pipeline Status "Sizes short" chip, session 7). */
export const sizesShort = (r: ReconResult): boolean => r.rows.some((x) => x.cutRed || x.diffRed);
