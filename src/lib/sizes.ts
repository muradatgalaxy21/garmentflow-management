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
