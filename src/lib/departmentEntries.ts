import { supabase } from "@/integrations/supabase/client";

export type Department =
  | "accessories"
  | "cutting"
  | "sticker"
  | "printing"
  | "embroidery"
  | "quality"
  | "lot_bundling"
  | "stitching"
  | "button_ops"
  | "clipping"
  | "press"
  | "quality_final"
  | "packing";
export type EntryStage = "start" | "end";
export type SubDepartment = "singer" | "overlock" | "flatlock" | "lock_stitch";
export type ButtonOperation = "button" | "buttonhole" | "eyelet" | "bartack";
export type QualityVerdict = "confirm" | "alter" | "reject";
/** Departments an "alter" verdict can route a bundle back to (stages 1-9, excluding quality_final/packing themselves). */
export type ReworkDepartment = Exclude<Department, "quality_final" | "packing">;

export const DEPARTMENT_LABELS: Record<Department, string> = {
  accessories: "Accessories",
  cutting: "Cutting",
  sticker: "Sticker",
  printing: "Printing",
  embroidery: "Embroidery",
  quality: "Quality",
  lot_bundling: "Lot Bundling",
  stitching: "Stitching Hall",
  button_ops: "Button / Buttonhole / Eyelet / Bartack",
  clipping: "Clipping",
  press: "Press",
  quality_final: "Quality (Final)",
  packing: "Packing",
};

export const QUALITY_VERDICT_LABELS: Record<QualityVerdict, string> = {
  confirm: "Confirm — Pass",
  alter: "Alter — Send Back",
  reject: "Reject",
};

export const BUTTON_OPERATION_LABELS: Record<ButtonOperation, string> = {
  button: "Button",
  buttonhole: "Buttonhole",
  eyelet: "Eyelet",
  bartack: "Bartack",
};

export const SUB_DEPARTMENT_LABELS: Record<SubDepartment, string> = {
  singer: "Singer",
  overlock: "Overlock",
  flatlock: "Flatlock",
  lock_stitch: "Lock Stitch",
};

export async function insertDepartmentEntry(params: {
  department: Department;
  batchId: string;
  workerId: string;
  stage?: EntryStage;
  payload: Record<string, unknown>;
  totalCost?: number | null;
  inventoryItemId?: string | null;
}) {
  const { data, error } = await supabase
    .from("department_entries")
    .insert({
      department: params.department,
      batch_id: params.batchId,
      worker_id: params.workerId,
      stage: params.stage ?? "start",
      payload: params.payload,
      total_cost: params.totalCost ?? null,
      inventory_item_id: params.inventoryItemId ?? null,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

/**
 * Departments where quantity is counted ONCE, at END (BUG-6): START asks no
 * quantity and stores no cost; pay/cost = START rate x END quantity_completed,
 * stamped on the END row when admin accepts the END.
 */
export const END_PAID_DEPARTMENTS: readonly Department[] = [
  "sticker", "printing", "embroidery", "quality", "stitching",
  "button_ops", "clipping", "press", "quality_final", "packing",
];

/** rate x completed pieces; null when the rate is unknown. Wasted pieces are unpaid. */
export function computeEndCost(rate: unknown, completed: unknown): number | null {
  if (typeof rate !== "number" || typeof completed !== "number") return null;
  return rate * completed;
}

/** Cost to show/sum for an entry: legacy START rows of END-paid departments carry a stale total_cost — ignore it. */
export function entryCost(e: { department: Department; stage: EntryStage; total_cost: number | null }): number | null {
  if (e.stage === "start" && END_PAID_DEPARTMENTS.includes(e.department)) return null;
  return e.total_cost;
}

/** Pieces to show/sum for an entry: START rows of END-paid departments hold no real piece count. */
export function entryPieces(e: { department: Department; stage: EntryStage; payload: Record<string, unknown> }): number | null {
  if (e.stage === "start" && END_PAID_DEPARTMENTS.includes(e.department)) return null;
  if (isPendingOfficeRow(e.payload)) return null;
  return getEntryPieceCount(e.payload ?? {});
}

/** Office slip row the owner has not accepted yet: counts for nothing (pieces or pay) until accepted. */
export function isPendingOfficeRow(payload: Record<string, unknown> | null | undefined): boolean {
  return payload?.office_entry === true && payload?.accepted !== true;
}

/** Rate chosen at this worker's latest START for the batch+department (stored in START payload.rate_per_piece). */
export async function getStartRate(batchId: string, department: Department, workerId: string): Promise<number | null> {
  const { data } = await supabase
    .from("department_entries")
    .select("payload")
    .eq("batch_id", batchId)
    .eq("department", department)
    .eq("worker_id", workerId)
    .eq("stage", "start")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const rate = (data?.payload as Record<string, unknown> | null)?.rate_per_piece;
  return typeof rate === "number" ? rate : null;
}

/** On admin accept of an END: stamp total_cost = rate x quantity_completed on this worker's unstamped END rows. */
export async function stampEndCost(batchId: string, department: Department, workerId: string) {
  const { data, error } = await supabase
    .from("department_entries")
    .select("id, payload")
    .eq("batch_id", batchId)
    .eq("department", department)
    .eq("worker_id", workerId)
    .eq("stage", "end")
    .is("total_cost", null);
  if (error) throw error;
  for (const row of data ?? []) {
    const p = (row.payload as Record<string, unknown>) ?? {};
    // Office slip rows are paid only when the owner accepts that slip (resolve_office_entry).
    if (isPendingOfficeRow(p)) continue;
    const cost = computeEndCost(p.rate_per_piece, p.quantity_completed);
    if (cost === null) continue;
    const { error: upErr } = await supabase.from("department_entries").update({ total_cost: cost }).eq("id", row.id);
    if (upErr) throw upErr;
  }
}

/** Files an inbox message asking admin to approve a stock-consuming entry (accessories/cutting). Stock is deducted only on approval. */
export async function requestEntryApproval(params: {
  entryId: string;
  department: Department;
  batchId: string;
  workerId: string;
  styleNumber?: string;
  description: string;
}) {
  const { error } = await supabase.from("worker_inbox_messages").insert({
    type: "entry_approval",
    worker_id: params.workerId,
    batch_id: params.batchId,
    department: params.department,
    message: `Batch ${params.styleNumber ?? params.batchId}, ${DEPARTMENT_LABELS[params.department]} entry: ${params.description}. Accept to deduct stock.`,
    payload: { entry_id: params.entryId },
  });
  if (error) throw error;
}

/** Logs a stock movement — the `apply_inventory_movement` DB trigger updates quantity_on_hand atomically. */
export async function recordInventoryMovement(
  itemId: string,
  quantity: number,
  type: "in" | "out" | "adjust",
  performedBy: string,
  reason: string
) {
  if (!itemId || quantity <= 0) return;
  const { error } = await supabase.from("inventory_movements").insert({
    item_id: itemId,
    quantity,
    type,
    performed_by: performedBy,
    reason,
  });
  if (error) throw error;
}

/** Deletes a logged work entry and, if it consumed a tracked inventory item, restocks the quantity. */
export async function deleteDepartmentEntryAndRestock(
  entry: {
    id: string;
    inventory_item_id?: string | null;
    payload?: Record<string, unknown> | null;
    batch_id?: string;
    department?: Department;
  },
  performedBy: string
) {
  const { error } = await supabase.from("department_entries").delete().eq("id", entry.id);
  if (error) throw error;

  const payload = entry.payload ?? {};
  const qty = typeof payload.quantity === "number" ? payload.quantity : 0;
  if (entry.inventory_item_id && qty > 0 && payload.arrival === true) {
    // Accessories arrival ADDED stock — deleting it takes that stock back out.
    await recordInventoryMovement(entry.inventory_item_id, qty, "out", performedBy, "Removed — deleted accessories arrival");
  } else {
    // Entries still awaiting (or denied) approval never deducted stock — nothing to restock.
    const stockTaken = payload.stock_status !== "pending" && payload.stock_status !== "denied";
    if (entry.inventory_item_id && qty > 0 && stockTaken) {
      await recordInventoryMovement(entry.inventory_item_id, qty, "in", performedBy, "Restock — deleted work entry");
    }
  }

  // If this was the last department_entries row for this batch+department, the
  // open/closed batch_department_status row it left behind is now stale (e.g. a
  // worker's dashboard showing "Open Batch Work" for a batch whose entries were
  // all deleted) — clear it so the department can be scanned fresh.
  if (entry.batch_id && entry.department) {
    const { count } = await supabase
      .from("department_entries")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", entry.batch_id)
      .eq("department", entry.department);
    if (!count) {
      await supabase
        .from("batch_department_status")
        .delete()
        .eq("batch_id", entry.batch_id)
        .eq("department", entry.department);
    }
  }
}

export interface BundleQualityStatus {
  bundle_id: string;
  latest_verdict: QualityVerdict;
  routed_to_department: ReworkDepartment | null;
  is_quality_complete: boolean;
}

/** Latest quality_final verdict per bundle for this batch — stage 11's computed "quality complete" status. */
export async function fetchBundleQualityStatuses(batchId: string): Promise<Map<string, BundleQualityStatus>> {
  const { data } = await supabase
    .from("bundle_quality_status")
    .select("bundle_id, latest_verdict, routed_to_department, is_quality_complete")
    .eq("batch_id", batchId);
  const rows = (data as unknown as BundleQualityStatus[]) ?? [];
  return new Map(rows.map((r) => [r.bundle_id, r]));
}

interface SequenceRow {
  department: Department;
  order_index: number;
  parallel_group: number;
}

interface StatusRow {
  department: Department;
  status: "open" | "closed";
}

export interface GateResult {
  allowed: boolean;
  reason?: string;
  blockedByDepartment?: Department;
}

/** Departments that must be closed before `department` can be worked, per department_sequence. */
export async function checkDepartmentGate(batchId: string, department: Department): Promise<GateResult> {
  const { data: sequence } = await supabase
    .from("department_sequence")
    .select("department, order_index, parallel_group")
    .order("order_index");

  const rows = (sequence ?? []) as SequenceRow[];
  const current = rows.find((r) => r.department === department);
  if (!current) return { allowed: true };

  // Accessories never gates later stages (owner decision 04-Dec-2026): it has its own start/close for timing only.
  const earlier = rows.filter((r) => r.order_index < current.order_index && r.department !== "accessories");
  if (earlier.length === 0) return { allowed: true };

  const { data: statuses } = await supabase
    .from("batch_department_status")
    .select("department, status")
    .eq("batch_id", batchId);

  const statusMap = new Map(((statuses ?? []) as StatusRow[]).map((s) => [s.department, s.status]));

  // Group earlier stages by order_index: a stage is "cleared" once ANY department
  // sharing that order_index is closed (sticker/printing/embroidery are alternatives).
  const earlierByOrder = new Map<number, SequenceRow[]>();
  for (const row of earlier) {
    const list = earlierByOrder.get(row.order_index) ?? [];
    list.push(row);
    earlierByOrder.set(row.order_index, list);
  }

  for (const [, group] of earlierByOrder) {
    const cleared = group.some((r) => statusMap.get(r.department) === "closed");
    if (!cleared) {
      const blocker = group[0];
      return {
        allowed: false,
        blockedByDepartment: blocker.department,
        reason: `Previous department "${DEPARTMENT_LABELS[blocker.department]}" hasn't finished this batch yet.`,
      };
    }
  }

  return { allowed: true };
}

export interface DepartmentStatusRow {
  status: "open" | "closed";
  opened_by: string;
  start_verification_status: "pending" | "accepted" | "denied";
  end_enabled: boolean;
  end_verification_status: "none" | "pending" | "accepted" | "denied" | "reprocess";
}

export async function getDepartmentStatus(batchId: string, department: Department) {
  const { data } = await supabase
    .from("batch_department_status")
    .select("status, opened_by, start_verification_status, end_enabled, end_verification_status")
    .eq("batch_id", batchId)
    .eq("department", department)
    .maybeSingle();
  return data as DepartmentStatusRow | null;
}

/** Start scan: opens the department and files a start-verification message in the admin inbox. */
export async function openDepartment(
  batchId: string,
  department: Department,
  workerId: string,
  styleNumber?: string
) {
  const existing = await getDepartmentStatus(batchId, department);
  if (existing) return;
  const { error } = await supabase.from("batch_department_status").insert({
    batch_id: batchId,
    department,
    status: "open",
    opened_by: workerId,
  });
  if (error) throw error;

  const { error: msgError } = await supabase.from("worker_inbox_messages").insert({
    type: "batch_start_verification",
    worker_id: workerId,
    batch_id: batchId,
    department,
    message: `Batch ${styleNumber ?? batchId} started in ${DEPARTMENT_LABELS[department]}. Accept to enable the End QR scan.`,
  });
  if (msgError) throw msgError;
}

/** Admin-only: finalizes an accepted end verification by closing the department. */
export async function closeDepartment(batchId: string, department: Department, adminId: string) {
  const { error } = await supabase
    .from("batch_department_status")
    .update({ status: "closed", closed_by: adminId, closed_at: new Date().toISOString() })
    .eq("batch_id", batchId)
    .eq("department", department);
  if (error) throw error;
}

/** End scan: does NOT close the department — files an end-verification message and waits for admin. */
export async function submitEndForVerification(params: {
  batchId: string;
  department: Department;
  workerId: string;
  styleNumber?: string;
  quantityCompleted: number;
  quantityWasted: number;
  notes?: string | null;
}) {
  const { batchId, department, workerId, styleNumber, quantityCompleted, quantityWasted, notes } = params;

  const { error: statusError } = await supabase
    .from("batch_department_status")
    .update({ end_verification_status: "pending" })
    .eq("batch_id", batchId)
    .eq("department", department);
  if (statusError) throw statusError;

  const { error: msgError } = await supabase.from("worker_inbox_messages").insert({
    type: "batch_end_verification",
    worker_id: workerId,
    batch_id: batchId,
    department,
    message: `Batch ${styleNumber ?? batchId} end scan confirmed in ${DEPARTMENT_LABELS[department]}: ${quantityCompleted} completed, ${quantityWasted} wasted.`,
    payload: {
      quantity_completed: quantityCompleted,
      quantity_wasted: quantityWasted,
      notes: notes || null,
    },
  });
  if (msgError) throw msgError;
}

/** Numeric payload keys worth rolling up into the stage-13 auto-generated batch report. */
const REPORT_NUMERIC_KEYS = [
  "quantity", "checked_qty", "pass_qty", "defect_qty",
  "pcs_completed", "pcs", "pcs_pressed", "cartons_packed", "waste",
] as const;

/** Priority order for picking the single "pieces done" number out of a department_entries payload — field names differ per department form. */
const PIECE_COUNT_KEYS = [
  "quantity_completed", "total_pcs", "pcs_completed", "pcs_pressed", "pcs", "quantity", "total_quantity", "checked_qty", "pcs_count",
] as const;

/** Best-effort "pieces" figure for a work entry, across every department's payload shape. Packing counts as cartons x pcs/carton. */
export function getEntryPieceCount(payload: Record<string, unknown>): number | null {
  const cartons = payload.cartons_packed;
  const perCarton = payload.pcs_per_carton;
  if (typeof cartons === "number" && typeof perCarton === "number") return cartons * perCarton;
  for (const key of PIECE_COUNT_KEYS) {
    const value = payload[key];
    if (typeof value === "number") return value;
  }
  return null;
}

export interface DepartmentReportRow {
  department: Department;
  entryCount: number;
  /** Earliest START / latest END entry timestamp (ISO); null when none logged. */
  startDate: string | null;
  endDate: string | null;
  totals: Record<string, number>;
}

export interface BatchReport {
  departments: DepartmentReportRow[];
  qualityVerdicts: Record<QualityVerdict, number>;
  bundleCount: number;
}

/** Rolls up pass/waste/reject numbers per stage for a batch — stage 13's "auto-generated batch report". */
export async function generateBatchReport(batchId: string): Promise<BatchReport> {
  const [{ data: entries }, { data: checks }, { count: bundleCount }] = await Promise.all([
    supabase.from("department_entries").select("department, payload, stage, created_at").eq("batch_id", batchId),
    // Latest verdict per bundle (same view BatchPipelineStatusPage uses) — querying
    // bundle_quality_checks directly would double-count bundles re-checked after "alter".
    supabase.from("bundle_quality_status").select("latest_verdict").eq("batch_id", batchId),
    supabase.from("production_bundles").select("id", { count: "exact", head: true }).eq("batch_id", batchId),
  ]);

  const byDept = new Map<Department, DepartmentReportRow>();
  for (const row of entries ?? []) {
    const dept = row.department as Department;
    const payload = (row.payload as Record<string, unknown>) ?? {};
    if (isPendingOfficeRow(payload)) continue;
    let entry = byDept.get(dept);
    if (!entry) {
      entry = { department: dept, entryCount: 0, startDate: null, endDate: null, totals: {} };
      byDept.set(dept, entry);
    }
    entry.entryCount += 1;
    const at = (row as { created_at?: string }).created_at;
    const stage = (row as { stage?: string }).stage;
    if (at && stage === "start" && (!entry.startDate || at < entry.startDate)) entry.startDate = at;
    if (at && stage === "end" && (!entry.endDate || at > entry.endDate)) entry.endDate = at;
    for (const key of REPORT_NUMERIC_KEYS) {
      const val = payload[key];
      if (typeof val === "number") {
        entry.totals[key] = (entry.totals[key] ?? 0) + val;
      }
    }
  }

  const qualityVerdicts: Record<QualityVerdict, number> = { confirm: 0, alter: 0, reject: 0 };
  for (const c of checks ?? []) {
    const v = c.latest_verdict as QualityVerdict;
    qualityVerdicts[v] = (qualityVerdicts[v] ?? 0) + 1;
  }

  return {
    departments: [...byDept.values()].sort((a, b) => DEPARTMENT_LABELS[a.department].localeCompare(DEPARTMENT_LABELS[b.department])),
    qualityVerdicts,
    bundleCount: bundleCount ?? 0,
  };
}
