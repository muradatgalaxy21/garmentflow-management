// Per-size plan helpers (plans/05-size-tracking.md). Rules mirror the DB trigger validate_batch_size_plan.
// `type` (not interface) so SizeRow[] is assignable to the Supabase Json column type.
export type SizeRow = { size: string; qty: number };
/** Editor row: qty is a string while typing. */
export type SizeDraft = { size: string; qty: string };

export const MAX_SIZES = 30;
export const MAX_LABEL = 12;

/** "16, 18, S ,M" -> ["16","18","S","M"] (trimmed, empties dropped; duplicates kept so validatePlan can flag them). */
export const parseSizeLabels = (text: string): string[] =>
  text.split(",").map((s) => s.trim()).filter(Boolean);

/** Editor drafts -> plan rows (trimmed labels, integer qty; non-numeric qty becomes NaN and fails validation). */
export const normalizePlan = (rows: SizeDraft[]): SizeRow[] =>
  rows.map((r) => ({ size: r.size.trim(), qty: /^\d+$/.test(r.qty.trim()) ? Number(r.qty.trim()) : NaN }));

export const planTotal = (rows: SizeDraft[] | SizeRow[]): number =>
  rows.reduce((s, r) => s + (Number.isInteger(Number(r.qty)) && String(r.qty).trim() !== "" ? Number(r.qty) : 0), 0);

/** Returns the first error message, or null when the plan is valid. */
export function validatePlan(rows: SizeDraft[] | SizeRow[]): string | null {
  const plan = (rows as Array<SizeDraft | SizeRow>).map((r) =>
    typeof r.qty === "number" ? { size: r.size.trim(), qty: r.qty } : normalizePlan([r as SizeDraft])[0]);
  if (plan.length < 1) return "Enter the size breakdown";
  if (plan.length > MAX_SIZES) return `A size breakdown needs 1 to ${MAX_SIZES} sizes`;
  const seen = new Set<string>();
  for (const r of plan) {
    if (r.size.length < 1 || r.size.length > MAX_LABEL) return `Size label must be 1 to ${MAX_LABEL} characters`;
    const k = r.size.toLowerCase();
    if (seen.has(k)) return `Size label "${r.size}" is repeated`;
    seen.add(k);
    if (!Number.isInteger(r.qty) || r.qty < 1) return `Quantity for size "${r.size}" must be a whole number of at least 1`;
  }
  return null;
}

/** Copy of the previous batch's plan for "Add another batch" (fresh objects, same labels and quantities). */
export const copyPlan = (prev: SizeDraft[]): SizeDraft[] => prev.map((r) => ({ ...r }));

/** Plan from the DB (jsonb) -> editor drafts. */
export const planToDrafts = (plan: unknown): SizeDraft[] =>
  Array.isArray(plan) ? plan.map((p: SizeRow) => ({ size: String(p.size), qty: String(p.qty) })) : [];

/** Plan from a jsonb column, or null when the batch has none (legacy). */
export const asPlan = (v: unknown): SizeRow[] | null => (Array.isArray(v) && v.length ? (v as SizeRow[]) : null);

/** Worker grid prefill: every label with its plan qty. */
export const prefillFromPlan = (plan: SizeRow[]): Record<string, number> =>
  Object.fromEntries(plan.map((r) => [r.size, r.qty]));

export const sumSizes = (o: Record<string, number>): number => Object.values(o).reduce((s, n) => s + (Number(n) || 0), 0);

/** Plan labels in plan order, then any extra labels (in the order found). */
export const orderSizes = (plan: SizeRow[], extraLabels: string[] = []): string[] => {
  const labels = plan.map((r) => r.size);
  for (const l of extraLabels) if (!labels.includes(l)) labels.push(l);
  return labels;
};

/** {S:10, M:20} -> "S 10 · M 20", plan order first. */
export const formatSizes = (o: Record<string, number>, plan: SizeRow[] = []): string =>
  orderSizes(plan, Object.keys(o)).filter((l) => l in o).map((l) => `${l} ${o[l]}`).join(" · ");

/** One row of batch_size_actuals (per plan label). */
export type SizeActual = { size: string; cut: number; rejected: number; packed: number };
/** END-row totals of one department (batch_dept_totals). */
export type DeptTotal = { completed: number; wasted: number };

/** Grid starting point = the REMAINING amount per size (several workers may already have filed END rows). */
export function remainingStart(
  department: "cutting" | "quality_final" | "packing",
  plan: SizeRow[],
  actuals: SizeActual[],
  qf: DeptTotal = { completed: 0, wasted: 0 },
): { start: Record<string, number>; available?: Record<string, number>; qfBase?: number } {
  const act = new Map(actuals.map((r) => [r.size, r]));
  const cut = (l: string) => Number(act.get(l)?.cut ?? 0);
  if (department === "cutting") {
    // plan - already cut, floor 0
    return { start: Object.fromEntries(plan.map((r) => [r.size, Math.max(0, r.qty - cut(r.size))])) };
  }
  const cutTotal = plan.reduce((s, r) => s + cut(r.size), 0);
  if (department === "quality_final") {
    // rejects start at 0; completed base = cut total (plan total if nothing cut by size) - QF completed and rejected so far
    const base = cutTotal > 0 ? cutTotal : planTotal(plan);
    return {
      start: Object.fromEntries(plan.map((r) => [r.size, 0])),
      available: cutTotal > 0 ? Object.fromEntries(plan.map((r) => [r.size, cut(r.size)])) : prefillFromPlan(plan),
      qfBase: Math.max(0, base - qf.completed - qf.wasted),
    };
  }
  // packing: cut - rejected - packed (floor 0); plan qty for a size with no cutting data
  const available = Object.fromEntries(plan.map((r) => {
    const a = act.get(r.size);
    return [r.size, cut(r.size) > 0 ? Math.max(0, cut(r.size) - Number(a?.rejected ?? 0) - Number(a?.packed ?? 0)) : r.qty];
  }));
  return { start: { ...available }, available };
}

/** Prefill for a new Manager Entry row: what is left after the rows of the same slip already hold (floor 0). */
export const leftoverSizes = (start: Record<string, number>, held: Record<string, number>[]): Record<string, number> =>
  Object.fromEntries(Object.entries(start).map(([l, n]) => [l, Math.max(0, n - held.reduce((s, h) => s + (Number(h[l]) || 0), 0))]));
