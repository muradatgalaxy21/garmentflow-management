# 06 — Accessories as a real stage (office entry, fabric unlocks Cutting)

Status: built on `feature/accessories-stage` (2026-12-04), applied on Test. Live pending.

## Why
Live since 2026-11-30 with no one on the worker portal; the owner enters everything from the admin side. Manager Entry skips Accessories (`OFFICE_DEPARTMENTS` in `src/lib/officeEntry.ts`; `submit_office_entry` rejects it), so Accessories can only be skipped ("Done before system"), never tracked.

## What the owner wants (2026-12-04)
1. A batch can be moved **into** the Accessories stage. That means the team is finding, gathering and deciding accessories. The time spent there shows up in analytics.
2. Accessories arrive one by one (zip, eyelet, tip, fabric…). Each one is entered when it arrives, so a batch has many entries.
3. **Fabric is the gate.** Once fabric has arrived, Cutting (and the stages after it) open, even if other accessories are still pending. With no fabric, Cutting stays locked.
4. Entries come from Manager Entry. Worker is optional. The entry shows "Entered by admin" when no worker is picked.

## Current mechanics (verified)
- Gate: `department_gate_blocker()` (migration `20261128000000`) + `checkDepartmentGate()` in `src/lib/departmentEntries.ts`. A stage opens when every earlier `department_sequence.order_index` has a **closed** `batch_department_status` row. Accessories is order_index 1, so Cutting waits for Accessories to close.
- Factory Accessories form (`AccessoriesForm.tsx`): one `department_entries` row (stage `start`, `inventory_item_id`, payload qty/unit/cost, `stock_status: pending`) plus an Inbox approval. Stock is deducted on Accept.
- `submit_office_entry` requires every row's worker to have the `worker` role.
- Fabric is inventory category `fabric`. It is not in `ACCESSORY_GROUPS`.

## Proposed design
- **Start:** "Start accessories" on the batch (Batches row menu + Manager Entry) opens `batch_department_status(accessories)` with `opened_at`. This is the analytics clock.
- **Arrival entry:** Manager Entry → Accessories shows the item picker (reuse `AccessoriesForm` logic, plus fabric items). Each save adds one `department_entries` row with `entered_by = admin`, `worker_id` nullable/optional, and `payload.office_entry = true`.
- **Gate change:** Cutting's blocker for Accessories becomes "has a fabric arrival entry, or Accessories closed, or skipped". Same rule in SQL and TS. Other gates are unchanged.
- **Close:** "All accessories received" (checkbox on the slip or a batch action) closes Accessories. This can happen after Cutting has started.
- **Analytics:** per batch, time from Accessories start → fabric arrived → closed. Shown in batch detail; dashboard average later.
- **Batch list:** a fabric-arrived batch with open Accessories shows as "Accessories · waiting on N items" (or similar), not "Blocked".

## Decisions (owner, 2026-12-04)
- **Stock:** an Accessories arrival entry **adds** the item to Inventory (`inventory_movements` type `in`), tagged to the order. Tracking of that stock starts at this entry. The stock is meant for that order, but leftovers can be used on other orders. No automatic deduction at arrival.
- **No gate.** Accessories (fabric included) does **not** lock Cutting or any later stage. The owner decides when to move a batch to Cutting. Remove Accessories from the gate in `department_gate_blocker()` and `checkDepartmentGate()`. Accessories still has its own start/close for time tracking.
- **Tag by order/client, not batch:** Inventory shows which order (and so which client) an accessory or fabric arrived for. The batch is not stored. The same fabric can be used on other batches of the order, or on other orders.
- **Analytics:** accessories time is shown in **batch detail** and on **Pipeline Status**. Not on the Dashboard.
- **Worker:** optional. With no worker picked, the entry reads "Entered by admin".

- **Entry starts from a batch** (Manager Entry as today). The batch's order (and client) is what gets stored on the stock record.
- **Item match or create:** the form searches Inventory for the arriving item. On an exact match, pick that item and add the stock to it. With no match, the same form creates a new inventory item (name, category accessory/fabric, type, unit, unit cost, then the arrival quantity).

## Build-time defaults (state them in the PR; owner can override)
- "Exact match" = same category + type + name, case-insensitive, trimmed. For fabric, colour is part of the name. Matches are listed for the owner to pick, never chosen silently.
- Order tag lives on the `inventory_movements` row (`order_id`), so one item (e.g. "YKK zip 7in black") can hold stock from several orders. Inventory shows a per-order breakdown. Item-level tagging was rejected because the same item arrives for different orders.
- `worker_id`: nullable for office accessories rows (or store the admin id). Pay and worker reports must ignore these rows.

## Build order
1. Migration (Test only): drop Accessories from the gate; `inventory_movements.order_id`; RPC `submit_accessory_arrival(batch, item_id | new_item, qty, unit, worker?)`, which inserts the movement (`in`) and the `department_entries` row with `entered_by` and opens Accessories if needed. Admin/`batches.update` only. Respect batch pause.
2. `checkDepartmentGate()` mirror + `department-gate.test.ts`.
3. Manager Entry: Accessories department shows the arrival form (reuse the `AccessoriesForm` search, plus a fabric category and a create-new-item path). "All accessories received" closes the stage.
4. Inventory page: order/client column or breakdown per item.
5. Batch detail + Pipeline Status: accessories start → each arrival → closed, with days.
6. Staff Helper `kb.ts`, `progress.md`, regenerate types. Live rollout is a separate step.

## Touches
Migration (gate fn, `submit_office_entry` or a new `submit_accessory_arrival` RPC, `worker_id` nullability), `src/lib/departmentEntries.ts` gate mirror, `src/lib/officeEntry.ts`, `ManagerEntryPage.tsx`, `src/lib/batchState.ts`, batch detail, tests (`department-gate`, `office-entry`, `batch-state`), Staff Helper `kb.ts`. Apply on Test first. Live is a separate step.
