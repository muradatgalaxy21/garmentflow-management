# 05 — Per-size tracking for production batches ("approach A")

Planned 2026-12-04, approach chosen by the owner. Planning only: no app code, no migration, no Supabase project touched by this document. Build one session at a time (see Sessions), Test project first, Live as a separate explicit step.

## Goal
Know, per size, how many pieces were planned, cut, rejected at final quality, and packed, so a shortage in one size (e.g. 2XL) is visible before dispatch. Today a batch has only `total_quantity`; the one size datum is `batch_pack_ratios` (carton mix, read-only on the Packing form).

Real shape: client "Classic Garments", one order per article ("EA7 Hood Zipper Track Suit"), one batch per colour (Black, 100 pcs). Paper sheet per colour: 16, 18, 20, 22, 24, 26, S, M, L, XL, 2XL, 3XL = 5,5,5,5,5,5,10,20,20,10,5,5 = 100. Size sets differ per article, so sizes are free labels kept in the order entered.

## Decisions already made (owner)
1. Planned size breakdown on the batch (label -> qty), entered when the batch is created (several batches per New Batch dialog).
2. Sizes recorded only at Cutting (pieces cut), Quality Final (rejects), Packing (packed). Every middle department stays total-only and unchanged.
3. Worker UI: size grid prefilled from the plan, worker changes only the differences. Large touch targets, minimal typing, bilingual (en / ur / roman-ur).
4. Reconcile report on the batch detail: per size Plan / Cut / Reject / Packed / Difference, shortages highlighted.
5. Pay stays per piece on totals. Sizes never change pay.

## Design in one paragraph (smallest that works)
No new tables. The plan is one nullable JSON array column on `production_batches` (`size_plan`, array keeps entry order; a JSON object would not). Actuals live in the existing `department_entries.payload` of the END row as `sizes_completed` / `sizes_wasted`, written by the existing End confirmation form and the existing Manager Entry RPC. Two DB triggers keep everything consistent: plan sums to `total_quantity`, and an END row's per-size numbers sum to the existing `quantity_completed` / `quantity_wasted` that pay already uses. Reconcile is computed in a pure TypeScript function from those rows, so there is nothing stored that can drift and deleting an entry fixes the report automatically. No new permission.

## Data model

### `production_batches.size_plan jsonb NULL`
- `NULL` = no breakdown. Every existing batch stays `NULL` and behaves exactly as today (`total_quantity` free).
- Shape: `[{"size":"16","qty":5},{"size":"S","qty":10}, ...]`, order = display order everywhere.
- Trigger `validate_batch_size_plan` (BEFORE INSERT OR UPDATE OF size_plan, total_quantity), SECURITY DEFINER, `search_path = public`:
  - array of 1..30 objects; `size` text, trimmed, 1..12 chars; `qty` integer >= 1; labels unique ignoring case ("xl" vs "XL").
  - **sum of `qty` = `total_quantity`** whenever `size_plan IS NOT NULL` (validated in DB; in the UI the quantity box becomes the derived sum, see below).
  - On UPDATE that changes `size_plan` or `total_quantity`: only when `OLD.status = 'in_progress'`. This blocks edits on paused, completed and cancelled batches (pause rule: a write path on batches must respect it). Status-only updates (pause, complete, cancel) do not touch this check.
  - Setting `size_plan` back to `NULL` is refused if any `department_entries` row of the batch already carries `sizes_*` (would orphan the numbers).
- Why a column and not a table: one `.insert(batchRows)` call keeps "all or none" for multi-batch create (a child table would need two calls or an RPC); no new RLS surface; workers already read `production_batches` (CuttingForm does), so the grid can read the plan with no new policy; jsonb array with ordinality keeps order.
- `total_quantity` stays NOT NULL and > 0. Relationship: with a plan it is always the sum (DB enforced); without a plan it is typed as today.

### `department_entries.payload` additions (no column)
| Department | Row | New key | Must equal (existing pay/total field) |
|---|---|---|---|
| cutting | END | `sizes_completed` `{label: int}` | `quantity_completed` |
| packing | END | `sizes_completed` | `quantity_completed` |
| quality_final | END | `sizes_wasted` | `quantity_wasted` (rejects) |

Trigger `validate_entry_sizes` (BEFORE INSERT OR UPDATE OF payload ON `department_entries`), SECURITY DEFINER:
- `sizes_*` on any other department or on a START row: refused.
- Batch has no plan: `sizes_*` refused ("this batch has no size breakdown"); row accepted as today.
- Batch has a plan, row is a size department END:
  - worker rows: the key must be present (an empty `{}` is fine for "none"), otherwise refused with "Enter pieces by size". Office rows (`payload.office_entry = true`) may omit it (they show as Unsized, see Reconcile).
  - every value an integer >= 0; every key an exact label of the current plan; **sum of values = the paired total field**. Refused otherwise.
- UPDATE: re-check only if `quantity_*` or `sizes_*` changed (the owner's accept step adds `accepted: true` and `total_cost`, which must keep working untouched).
- Over-plan counts (cut 21 of a planned 20) are allowed and flagged in the report, never blocked: real floors over-cut.
- Pause: the existing `block_entries_when_paused` INSERT trigger on `department_entries` already covers worker rows and the Manager Entry RPC's inserts. No new pause code on entries; the plan trigger covers plan edits.

### What does not change
- `department_cost_rates`, `batch_phase_panel_rates`, `computeEndCost`, `stampEndCost`, `resolve_office_entry` pay math: untouched. `PIECE_COUNT_KEYS` / `REPORT_NUMERIC_KEYS` in `departmentEntries.ts` must never gain `sizes_*` (a vitest guards this).
- `batch_pack_ratios` (carton mix) stays independent. Packing form keeps showing it read-only. No link to the plan in this plan.
- `inventory_movements`: no size touches stock. Existing cutting fabric flow unchanged.
- Bundles (`production_bundles`) and `bundle_quality_checks` stay size-less. Quality Final verdicts are per bundle; only the END rejects count is split by size.
- No new permission, so no `permissions.test.ts` change: creating a plan uses `batches.create`, editing it `batches.update`, viewing reconcile `batches.view` (existing gates; the DB trigger is not role-based). No new table, so `rls-coverage.test.ts` is unaffected.

## UI changes by file

### New shared pieces
- `src/lib/sizes.ts` (pure, tested): `parseSizeLabels("16,18, S ,M")`, `normalizePlan`, `validatePlan` (same rules as the trigger), `planTotal`, `copyPlan(prev)`, `prefillFromPlan`, `sumSizes`, `orderSizes(plan, extraLabels)`, `formatSizes(obj, plan)` ("S 10 · M 20").
- `src/components/admin/SizePlanEditor.tsx`: label + qty rows, "Paste sizes" single text field (comma separated, fills the labels fast, e.g. all 12 at once), Add / remove row, live total. Used by New Batch and the batch-detail edit dialog.
- `src/components/factory/department-forms/SizeGrid.tsx`: worker grid (below).
- `src/components/admin/SizeReconcileTable.tsx`: the report table (below). Reuses `StatusBadge`, `EmptyState`, `fmt*` from `src/lib/format.ts`.

### `src/pages/admin/BatchManagementPage.tsx`
- New Batch dialog (`newRows`, `emptyBatchRow`, `handleCreate`): each batch row gets a collapsible "Sizes (optional)" section holding `SizePlanEditor`. Row state adds `sizes: {size, qty}[]`.
  - "Add another batch" (today copies the previous qty and material) now also **copies the previous row's sizes and quantities**, style number cleared. Colours of one article usually share labels; the owner edits only the numbers that differ.
  - While a row has sizes, its Quantity input is read-only and shows the sum; with no sizes it is the free field it is today. Sizes are optional at creation (see Open questions).
  - `batchSchema` gets optional `size_plan`; `handleCreate` sends `size_plan` only for rows that have sizes, so an un-migrated database still accepts plain batches. One insert call, all or none, unchanged.
- Batch detail sheet: new "Sizes" section above Dispatch. No plan: "No size breakdown" + "Add sizes" (`can("batches.update")`, in progress only). Plan: `SizeReconcileTable` + "Edit sizes" (dialog with `SizePlanEditor`, uses the existing confirm dialog because it can change the batch total; updates `size_plan` and `total_quantity` in one UPDATE). Removing a label that already has recorded numbers shows a warning (non-blocking, the numbers stay and show with Plan 0).
- The "Pack ratio" row is left as is.

### Worker UI: `EndConfirmationForm.tsx` (the one generic END form for every department)
- On mount, if `department` is cutting, quality_final or packing, read `production_batches.size_plan` for `batchId`. No plan: form is exactly today's.
- Plan present: `SizeGrid` replaces the numeric field(s) it governs:
  - cutting, packing: grid of "Done" per size, each prefilled with the planned qty. Completed quantity is the sum (read-only, big number). Wasted stays today's typed field.
  - quality_final: grid of "Rejects" per size, prefilled 0. Wasted = sum of rejects (read-only). Completed stays an editable field prefilled with plan total minus rejects (the worker only corrects it if pieces are really missing).
- `SizeGrid`: one row per size in plan order, label left, `-` / number / `+` right, each button 48px, number tappable for typing as a fallback. A row that differs from plan gets a coloured edge, so "what did I change" is visible. Footer shows "Total 98 / Plan 100". Long lists (12 sizes) scroll inside the card; Save stays reachable. Layout single column at 375px; RTL-safe (flex, logical spacing).
- Submit writes `sizes_completed` or `sizes_wasted` (all labels, including zeros) next to the unchanged `quantity_completed` / `quantity_wasted`. The inbox message payload from `submitEndForVerification` also carries the sizes so the owner sees them when accepting.
- The grid disables Save while the sum is 0 (same rule as today's "enter completed or wasted").
- `src/i18n/translations/{en,ur,roman-ur}.json`: new `factory.forms.sizes.*` keys (title "Pieces by size", "Rejects by size", "Plan", "Total", "Differs from plan", "Enter pieces by size", the error for a plan that changed meanwhile). Size labels themselves are never translated. Roman Urdu / Urdu strings need the same native-speaker pass flagged in plan.md section 6.

### Smaller worker/admin readers
- `src/components/factory/DepartmentEntryDetailDialog.tsx` currently prints nested payload with `JSON.stringify`; render `sizes_*` through `formatSizes` (also fixes the Worker detail and My Work dialogs that share it).
- `src/pages/admin/InboxPage.tsx` (end-verification and office-entry cards): one extra line with `formatSizes` when `payload.sizes_*` exists.

### Manager Entry (office path): decision
Yes for **Quality Final and Packing**, optional per row; **no for Cutting** in this plan.
- Reason for Cutting: the slip's "Panels done" is a panel count per panel label (cost only), not garments. It cannot be summed against a garment plan, so the DB rule "sizes sum = quantity_completed" would be false there. Cutting stays Unsized when entered through the office; the worker END gives the sized number. (Open question 1.)
- `src/lib/officeEntry.ts`: `OfficeRow` gains `sizes?: Record<string, number>`; `validateOfficeSlip` checks sum = the matching total for the two departments. `slipTotals` unchanged.
- `src/pages/admin/ManagerEntryPage.tsx`: for QF/Packing on a batch that has a plan, each row gets a "By size" expander using a compact `SizeGrid` variant (admin density); when used, "Pieces done" (packing) or "Wasted" (QF) becomes the derived sum. Not used = the row is Unsized.
- Migration replaces `submit_office_entry` (CREATE OR REPLACE from the latest definition in `20261128010000_office_entry_hardening.sql`) to copy `r->'sizes'` into the END payload under the department's key. The trigger does the validation, so there is no second rule to keep in sync. `resolve_office_entry` is not changed.

## Reconcile rules
Pure `reconcileSizes(plan, endEntries, deptStatuses)` in `src/lib/sizeReconcile.ts`. Inputs are the same row set the existing totals use: END rows of the three departments, excluding office rows not yet accepted (`isPendingOfficeRow`). That is why per-size and total can never disagree in the report.

Per size `s`, in plan order, then any extra label found in entries but not in the plan:
- `Plan` = plan qty (0 for an extra label).
- `Cut` = sum of cutting END `sizes_completed[s]`; `Reject` = sum of quality_final END `sizes_wasted[s]`; `Packed` = sum of packing END `sizes_completed[s]`.
- `Difference` = `Plan - Packed` (pieces still missing from the plan; negative = over).
- Colour rule (no false alarms mid-run): a Cut cell is red only when Cutting is closed and `Cut < Plan`; Difference is red only when Packing is closed and `Packed < Plan`; over-plan is amber. While a stage is open or not started the cell shows the number or a dash, uncoloured.
- Unsized row, shown only when non-zero: per department, existing total minus sized sum (legacy rows, office rows without sizes, and all cutting done through the office). Never counted into a size.
- Totals row; the plan total equals `total_quantity` by the DB rule.
- No plan: no table, just the "Add sizes" prompt. Nothing about the batch breaks.

Where it shows:
1. Batch detail sheet (main place, above).
2. Dispatch page batch report (`DispatchPage.tsx` / `generateBatchReport`): same table so the owner sees packed-per-size before logging a dispatch. Dispatch itself stays carton + pieces totals (`dispatch_availability` unchanged); per-size dispatch is not built.
3. Pipeline Status: one small "Sizes short" chip per batch in the existing row reasons, last session and optional. Batch list cards and the client portal: nothing.

## Edge cases
- **Plan edited after cutting started**: allowed while in progress. Entries keep their labels; new entries validate against the current plan. A removed label with data shows with Plan 0 and an "extra size" mark. The batch total follows the new sum (confirm dialog). A worker whose form was loaded before the edit gets the DB message and reloads the form.
- **Batch with no plan** (all existing batches): worker forms, office entry, reports, pay: identical to today. Trigger refuses sizes for them, so no half-states.
- **Plan added mid-run**: earlier END rows have no sizes; they show as Unsized, later ones sized. Fine.
- **Partial packing / several END rows**: all END rows are summed, same as `dispatch_availability`. A batch can have several accepted ENDs per department from different workers, or resubmissions.
- **Existing quirk, out of scope**: as the code reads today, a denied or reprocessed END keeps its `department_entries` row and the worker's resubmission adds another, so totals (and now sizes, equally) can count both. Reconcile agrees with the total on purpose. Raise a separate BUG if the owner wants denied rows excluded (Open question 11).
- **Alter / rework routing**: Quality Final `alter` sends a bundle back and does not reopen a department (known scope cut in plan.md section 4.2). Sizes are counted only at END rows, so re-checked pieces are never double counted. Rework changes no size field.
- **Deleted entries**: `deleteDepartmentEntryAndRestock` removes the row, sizes go with it, and reconcile recomputes. Nothing stored to fix.
- **Pause**: entry inserts blocked by the existing trigger; plan edits blocked by `validate_batch_size_plan`. Accepting an already filed END keeps working (UPDATE only), as today.
- **Offline / stale app**: a cached old bundle sending a plain END for a batch that has a plan gets "Enter pieces by size". Mitigation is rollout order, not code.
- **Over-cut, size not in plan, 0 in a size**: over is allowed and flagged; unknown label refused; 0 allowed.
- **Legacy `batch_pack_ratios` labels** may not match plan labels (free text on both). Not validated against each other.

## Migrations and rollout (Test then Live)
Timestamps reserved after `20261204000000`. Apply to Test (`sngupbpnojvvgvqarcgc`) only, never Live in these sessions.
1. `20261205000000_batch_size_plan.sql`: column, `validate_batch_size_plan`.
2. `20261205010000_entry_size_validation.sql`: `validate_entry_sizes` on `department_entries`.
3. `20261205020000_office_entry_sizes.sql`: `submit_office_entry` with `sizes` passthrough.
4. Regenerate `src/integrations/supabase/types.ts` from Test after (1) and again after (3) if the RPC signature changed (it should not; `_rows` is JSONB).

Live rollout (separate, on the owner's go; track in `progress.md`):
1. Apply 1, 2, 3 to Live. Safe first: no batch has a plan, so every new check is inert.
2. Deploy the front end (Vercel) with the grid, editors and reconcile. It sends `size_plan` only when the owner fills sizes.
3. Deploy the `staff-assistant` edge function with the updated `kb.ts`.
4. Only then create the first batch with sizes, on a new batch, not an in-progress one. Add a plan to a running batch only after workers' apps have refreshed (reload, or wait for the PWA update).
Rollback: the feature is dormant per batch; clearing `size_plan` (allowed while no sized entries exist) returns a batch to today's behaviour. Migrations are additive, nothing dropped.

## Tests
Vitest (`npm test`):
- `src/test/sizes.test.ts`: label parsing (spaces, empty, dup ignoring case, 13 chars, 31 sizes), plan sum vs total, `copyPlan` keeps labels and qtys, prefill, order preserved, `formatSizes`.
- `src/test/size-reconcile.test.ts`: no plan; each stage in progress (no red); Cutting closed with shortage (red Cut); Packing closed short / over; extra label after plan edit; Unsized from office rows and legacy rows; pending office rows ignored; Difference = Plan - Packed; multiple END rows summed.
- `src/test/office-entry.test.ts`: slip with sizes summing / not summing to the total; cutting rows reject sizes.
- `src/test/end-pay.test.ts`: an END payload with `sizes_*` gives the same `computeEndCost`, `entryPieces`, `getEntryPieceCount` as without; `sizes_*` not in the piece-count/report key lists.
- Permission and RLS tests: none needed (no new permission or table); say so in the PR.

`scripts/verify-size-tracking.cjs` (Test project, same pattern as `scripts/verify-office-entry.cjs`: service-role throwaway batch, sign in as admin / manager / worker, delete the batch at the end):
- plan insert: sum = total OK; sum != total refused; duplicate "xl"/"XL" refused; qty 0 refused; 31 sizes refused; batch without plan unaffected.
- worker END: with plan and no `sizes_completed` refused; sizes sum mismatch refused; unknown label refused; matching sum accepted; `sizes_*` on a START row or a non-size department refused; QF `sizes_wasted` vs `quantity_wasted`.
- office slip: QF/Packing row with sizes accepted; row without sizes accepted (Unsized); wrong sum refused; owner accept (`resolve_office_entry`) still stamps pay and does not trip the trigger; cost = rate x `quantity_completed` unchanged.
- pause: `set_batch_paused` then plan UPDATE refused and END insert refused; resume, both work. Completed batch plan UPDATE refused.
- clearing the plan refused once a sized entry exists.
- aggregate: per-size sums over the batch equal `sum(quantity_completed)` for sized rows.
Manual (browser, `dev-test` port 8081): desktop and 375px for New Batch with 3 colours, worker END in roman-ur and Urdu RTL, Manager Entry packing row with sizes, reconcile on a short batch.

## Staff Helper knowledge base (`supabase/functions/staff-assistant/kb.ts`)
- Batches: replace the "Sizes: a batch holds only its total quantity..." bullet with how sizes work (optional on New Batch; "Add another batch" copies sizes; quantity becomes the sum; edit sizes on batch detail while in progress; no breakdown = totals as before; Pack Ratio is separate).
- "Worker: logging work": at END for Cutting, Quality Final and Packing a size grid appears on batches with sizes (prefilled from the plan; change only what differs; rejects at Quality Final).
- Manager Entry bullet: Quality Final and Packing rows can take sizes; Cutting rows do not.
- Dispatch and Batch detail: the size report (Plan / Cut / Reject / Packed / Difference), when red shows, what Unsized means.
- Pipeline Status: "Sizes short" chip if session 7 ships it.
Deploy the function with the Live rollout.

## Sessions (one item per session, Sonnet medium unless noted)
Each session ends with `npx tsc --noEmit`, lint on touched files, `npm test`, a push of the branch, and a dated `progress.md` entry. Migrations to Test only.

| # | Session | Files | Done when |
|---|---|---|---|
| 1 | DB: batch size plan (Sonnet high, DB triggers) | `supabase/migrations/20261205000000_batch_size_plan.sql`, `scripts/verify-size-tracking.cjs` (plan + pause cases), regenerated `types.ts` | Applied on Test; verify script plan/pause cases all PASS; existing batches unchanged (no plan). |
| 2 | Admin: plan editor, New Batch, edit sizes | `src/lib/sizes.ts`, `src/components/admin/SizePlanEditor.tsx`, `BatchManagementPage.tsx` (New Batch, detail "Edit sizes"), `src/test/sizes.test.ts` | 3 colours with sizes created in one dialog (copy works, quantity = sum); a plain batch still creates; edit sizes on an in-progress batch; 375px checked; vitest green. |
| 3 | DB: entry size validation (Sonnet high) | `20261205010000_entry_size_validation.sql`, extend verify script (END cases, accept path, aggregate) | Every worker-END case in Tests passes on Test; a batch without plan accepts today's payloads untouched. |
| 4 | Worker UI: size grid at END | `SizeGrid.tsx`, `EndConfirmationForm.tsx`, `departmentEntries.ts` (`submitEndForVerification` payload), `DepartmentEntryDetailDialog.tsx`, `admin/InboxPage.tsx` line, `src/i18n/translations/*.json`, `src/test/end-pay.test.ts` | On Test as a worker: Cutting, QF and Packing ENDs save with sizes; a plan-less batch saves as before; grid usable at 375px in Roman Urdu and Urdu RTL; pay on the accepted END unchanged. |
| 5 | Reconcile report | `src/lib/sizeReconcile.ts`, `SizeReconcileTable.tsx`, `BatchManagementPage.tsx` detail section, `DispatchPage.tsx` report, `src/test/size-reconcile.test.ts` | Short and over cases show correct colours on Test data; no-plan batch shows the prompt; dispatch report shows the same numbers as the batch detail. |
| 6 | Manager Entry sizes | `20261205020000_office_entry_sizes.sql`, `officeEntry.ts`, `ManagerEntryPage.tsx`, `src/test/office-entry.test.ts`, verify script office cases | QF and Packing slips take sizes or none; owner accept still pays rate x done; Cutting slips unchanged. |
| 7 | Wrap-up (Opus high review before ship) | `BatchPipelineStatusPage.tsx` chip (optional), `kb.ts`, `docs/TESTING-CHECKLIST.md` (new IMP row), `progress.md`, `plan.md` | One Opus-high review of the full diff done; checklist row added; pending Live steps listed in `progress.md`; owner decides Live rollout. |

Order is 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7. Sessions 2 and 3 are independent of each other once 1 is applied. Sessions 4 and 5 need 3 and 2; 6 needs 3 and 4's `SizeGrid`.

## Open questions for the owner (recommended default in brackets)
1. **What does the cutter's END "Completed quantity" mean, garments or panels/lays?** The Manager Entry cutting slip says "Panels done". [Assume garments cut at the worker END; Cutting sizes come only from the worker; office cutting slips take no sizes and show as Unsized. If cutters count panels, tell us and Cutting moves to a different rule.]
2. **Are sizes mandatory when creating a batch?** [Optional, hint text encourages it. Making it required later is a one-line change.]
3. **Manager Entry for Quality Final / Packing: sizes required or optional?** [Optional per row; rows without sizes show as Unsized. Workers at END are required when the batch has a plan.]
4. **Prefill source for Quality Final and Packing grids.** Workers can read only their own entries, so they cannot see what Cutting actually cut. [Prefill from the plan. Prefill from upstream actuals would need a worker-readable totals function; add later if workers complain.]
5. **Definition of Difference.** [Plan minus Packed, with Reject and not-cut visible in their own columns. Alternative: Plan minus (Packed + Reject).]
6. **Plan edits allowed only while the batch is in progress** (blocked when paused, completed, cancelled). [Yes. A paused batch is resumed first.]
7. **Label rules.** [Unique ignoring case, 1 to 12 chars, free text (2XL and XXL are different labels), up to 30 sizes.]
8. **Editing a plan changes the batch total** to the new sum, even mid-run. [Yes, with a confirm dialog. Existing dispatch fallback uses `total_quantity`.]
9. **Over-cut / over-packed pieces.** [Allowed, shown amber, never blocked.]
10. **Pack Ratio** stays a separate carton-mix setting and is not checked against the plan labels. [Keep separate for now.]
11. **Denied or reprocessed END rows are currently still counted in totals** (as the code reads). [Do not fix inside this feature; log a separate BUG so totals and sizes stay in step.]
12. **Where else to show the report.** [Batch detail + Dispatch report now; Pipeline Status "Sizes short" chip in the last session only if you want it.]

## Left out on purpose
- Sizes at any department between Cutting and Quality Final, per-size bundles, per-size dispatch, per-size pay or rates.
- Size data in the client portal or on QR labels.
- Importing the paper sheet (CSV/photo). The "Paste sizes" field covers the labels; quantities are typed.
- Prefilling a batch's quantity from `orders.color_breakdown` (possible later: colour lines already exist per order).

## Status log
(empty; add dated `## YYYY-MM-DD HH:MM` entries per session)
