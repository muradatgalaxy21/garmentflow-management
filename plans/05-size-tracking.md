# 05 — Per-size tracking for production batches ("approach A")

Planned 2026-12-04, approach chosen by the owner. **Final 2026-12-04: owner answered all open questions (see "Owner answers"); where they differ from the first draft, the answers win and the sections below are already updated.** Planning only: no app code, no migration, no Supabase project touched by this document. Build one session at a time (see Sessions), Test project first, Live as a separate explicit step.

## Goal
Know, per size, how many pieces were planned, cut, rejected at final quality, and packed, so a shortage in one size (e.g. 2XL) is visible before dispatch. Today a batch has only `total_quantity`; the one size datum is `batch_pack_ratios` (carton mix, read-only on the Packing form).

Real shape: client "Classic Garments", one order per article ("EA7 Hood Zipper Track Suit"), one batch per colour (Black, 100 pcs). Paper sheet per colour: 16, 18, 20, 22, 24, 26, S, M, L, XL, 2XL, 3XL = 5,5,5,5,5,5,10,20,20,10,5,5 = 100. Size sets differ per article, so sizes are free labels kept in the order entered.

## Decisions already made (owner)
1. Planned size breakdown on the batch (label -> qty), entered when the batch is created (several batches per New Batch dialog).
2. Sizes recorded only at Cutting (pieces cut), Quality Final (rejects), Packing (packed). Every middle department stays total-only and unchanged.
3. Worker UI: size grid prefilled from the plan, worker changes only the differences. Large touch targets, minimal typing, bilingual (en / ur / roman-ur).
4. Reconcile report on the batch detail: per size Plan / Cut / Reject / Packed / Difference, shortages highlighted.
5. Pay stays per piece on totals. Sizes never change pay.
6. **Sizes are mandatory for every new batch.** The size ratio is fixed before cutting, and cutting follows it. Existing batches stay plan-less (legacy); the owner deletes and re-adds the ones without logged work.
7. **Worker grids prefill from upstream actuals, not the plan** (integrity): Quality Final from what Cutting actually cut, Packing from cut minus rejects minus already packed.
8. **Pack Ratio must use the plan's size labels** when the batch has a plan.
9. **Pipeline Status "Sizes short" chip is in scope.**

## Design in one paragraph (smallest that works)
No new tables. The plan is one JSON array column (required on new batches, NULL only on legacy rows) on `production_batches` (`size_plan`, array keeps entry order; a JSON object would not). Actuals live in the existing `department_entries.payload` of the END row as `sizes_completed` / `sizes_wasted`, written by the existing End confirmation form and the existing Manager Entry RPC. Two DB triggers keep everything consistent: plan sums to `total_quantity`, and an END row's per-size numbers sum to the existing `quantity_completed` / `quantity_wasted` that pay already uses. Reconcile is computed in a pure TypeScript function from those rows, so there is nothing stored that can drift and deleting an entry fixes the report automatically. No new permission.

## Data model

### `production_batches.size_plan jsonb NULL`
- `NULL` = no breakdown, allowed **only on rows that already exist when the migration runs** (legacy). Every existing batch stays `NULL` and behaves exactly as today (`total_quantity` free).
- **INSERT with `size_plan IS NULL` is refused** ("Enter the size breakdown"). Owner decision: sizes are fixed before cutting, so every new batch has a plan.
- Shape: `[{"size":"16","qty":5},{"size":"S","qty":10}, ...]`, order = display order everywhere.
- Trigger `validate_batch_size_plan` (BEFORE INSERT OR UPDATE OF size_plan, total_quantity), SECURITY DEFINER, `search_path = public`:
  - array of 1..30 objects; `size` text, trimmed, 1..12 chars; `qty` integer >= 1; labels unique ignoring case ("xl" vs "XL").
  - **sum of `qty` = `total_quantity`** whenever `size_plan IS NOT NULL` (validated in DB; in the UI the quantity box becomes the derived sum, see below).
  - On UPDATE that changes `size_plan` or `total_quantity`: only when `OLD.status = 'in_progress'`. This blocks edits on paused, completed and cancelled batches (pause rule: a write path on batches must respect it). Status-only updates (pause, complete, cancel) do not touch this check.
  - Setting a non-NULL `size_plan` back to `NULL` is always refused (sizes are mandatory). Adding a plan to a legacy batch is allowed.
  - Removing a label that the batch's `batch_pack_ratios` uses is refused ("Remove it from the Pack Ratio first").
- Trigger `validate_pack_ratio_sizes` (BEFORE INSERT OR UPDATE ON `batch_pack_ratios`): when the batch has a plan, every ratio key must be a label of the plan (matched ignoring case, stored as the plan's spelling). Legacy batches without a plan: unchanged free text.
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
  - the key must be present (an empty `{}` is fine for "none"), otherwise refused with "Enter pieces by size". This applies to worker rows **and** office rows for Quality Final and Packing (owner: same rule as batches). Only office **Cutting** rows may omit it, because the slip counts panels, not garments (they show as Unsized, see Reconcile).
  - every value an integer >= 0; every key an exact label of the current plan; **sum of values = the paired total field**. Refused otherwise.
- UPDATE: re-check only if `quantity_*` or `sizes_*` changed (the owner's accept step adds `accepted: true` and `total_cost`, which must keep working untouched).
- Over-plan counts (cut 21 of a planned 20) are allowed and flagged in the report, never blocked: real floors over-cut.
- Pause: the existing `block_entries_when_paused` INSERT trigger on `department_entries` already covers worker rows and the Manager Entry RPC's inserts. No new pause code on entries; the plan trigger covers plan edits.

### What does not change
- `department_cost_rates`, `batch_phase_panel_rates`, `computeEndCost`, `stampEndCost`, `resolve_office_entry` pay math: untouched. `PIECE_COUNT_KEYS` / `REPORT_NUMERIC_KEYS` in `departmentEntries.ts` must never gain `sizes_*` (a vitest guards this).
- `batch_pack_ratios` (carton mix) keeps its table and its read-only display on the Packing form, but on a batch with a plan its sizes must be plan labels (trigger above; the Pack Ratio dialog offers the plan labels as a picker instead of free text).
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
- New Batch dialog (`newRows`, `emptyBatchRow`, `handleCreate`): each batch row gets a required "Sizes" section holding `SizePlanEditor`. Row state adds `sizes: {size, qty}[]`.
  - "Add another batch" (today copies the previous qty and material) now also **copies the previous row's sizes and quantities**, style number cleared. Colours of one article usually share labels; the owner edits only the numbers that differ.
  - Sizes are **required** on every row: the section is always open, the Quantity input is read-only and shows the sum. Create is disabled until every row has a valid plan.
  - `batchSchema` gets required `size_plan` (same rules as `validatePlan`); `handleCreate` sends it for every row. One insert call, all or none, unchanged. (Session 1's migration must be on the database before session 2's front end ships, or inserts fail.)
- Batch detail sheet: new "Sizes" section above Dispatch. No plan (legacy only): "No size breakdown" + "Add sizes" (`can("batches.update")`, in progress only). Plan: `SizeReconcileTable` + "Edit sizes" (dialog with `SizePlanEditor`, uses the existing confirm dialog because it can change the batch total; updates `size_plan` and `total_quantity` in one UPDATE). Removing a label that already has recorded numbers shows a warning (non-blocking, the numbers stay and show with Plan 0).
- Pack Ratio dialog: on a batch with a plan, the size field becomes a select of the plan labels (no free typing); legacy batches keep free text.

### Worker UI: `EndConfirmationForm.tsx` (the one generic END form for every department)
- On mount, if `department` is cutting, quality_final or packing, read `production_batches.size_plan` for `batchId`. No plan: form is exactly today's.
- Plan present: `SizeGrid` replaces the numeric field(s) it governs:
  - Prefill comes from **upstream actuals** via a new RPC `batch_size_actuals(_batch_id)` (SECURITY DEFINER, `search_path = public`, returns per plan label: cut, rejected, packed from accepted END rows, the same row set reconcile uses; EXECUTE to `authenticated`, allowed for admin, anyone with `batches.view`, or a worker; workers cannot read other workers' entries directly, so this is the only way).
  - cutting: grid of "Done" per size, prefilled with the plan qty (nothing upstream). Completed = sum (read-only, big number). Wasted stays today's typed field.
  - quality_final: grid of "Rejects" per size, prefilled 0. Wasted = sum of rejects (read-only). Completed is prefilled with **cut total minus rejects** (falls back to plan total if no sized cutting row exists) and stays editable.
  - packing: grid of "Done" per size, prefilled with **cut − rejected − already packed** per size (floor 0; falls back to plan qty for a size with no sized cutting data). Completed = sum.
  - The grid footer shows both "Plan" and "Available" (upstream) so the worker sees a mismatch.
- `SizeGrid`: one row per size in plan order, label left, `-` / number / `+` right, each button 48px, number tappable for typing as a fallback. A row that differs from plan gets a coloured edge, so "what did I change" is visible. Footer shows "Total 98 / Plan 100". Long lists (12 sizes) scroll inside the card; Save stays reachable. Layout single column at 375px; RTL-safe (flex, logical spacing).
- Submit writes `sizes_completed` or `sizes_wasted` (all labels, including zeros) next to the unchanged `quantity_completed` / `quantity_wasted`. The inbox message payload from `submitEndForVerification` also carries the sizes so the owner sees them when accepting.
- The grid disables Save while the sum is 0 (same rule as today's "enter completed or wasted").
- `src/i18n/translations/{en,ur,roman-ur}.json`: new `factory.forms.sizes.*` keys (title "Pieces by size", "Rejects by size", "Plan", "Total", "Differs from plan", "Enter pieces by size", the error for a plan that changed meanwhile). Size labels themselves are never translated. Roman Urdu / Urdu strings need the same native-speaker pass flagged in plan.md section 6.

### Smaller worker/admin readers
- `src/components/factory/DepartmentEntryDetailDialog.tsx` currently prints nested payload with `JSON.stringify`; render `sizes_*` through `formatSizes` (also fixes the Worker detail and My Work dialogs that share it).
- `src/pages/admin/InboxPage.tsx` (end-verification and office-entry cards): one extra line with `formatSizes` when `payload.sizes_*` exists.

### Manager Entry (office path): decision
Yes for **Quality Final and Packing**, **required per row when the batch has a plan** (owner); **no for Cutting** in this plan.
- Reason for Cutting: the slip's "Panels done" is a panel count per panel label (cost only), not garments. It cannot be summed against a garment plan, so the DB rule "sizes sum = quantity_completed" would be false there. Cutting stays Unsized when entered through the office; the worker END gives the sized number. (Owner answer 1.)
- `src/lib/officeEntry.ts`: `OfficeRow` gains `sizes?: Record<string, number>`; `validateOfficeSlip` checks sum = the matching total for the two departments. `slipTotals` unchanged.
- `src/pages/admin/ManagerEntryPage.tsx`: for QF/Packing on a batch that has a plan, each row has a "By size" grid (compact `SizeGrid` variant, admin density, prefilled from `batch_size_actuals` like the worker form); "Pieces done" (packing) or "Wasted" (QF) is the derived sum. Saving is blocked until it is filled.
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
3. Pipeline Status: one small "Sizes short" chip per batch in the existing row reasons (in scope, session 7): shown when Cutting or Packing is closed and any size is below plan. Batch list cards and the client portal: nothing.

## Edge cases
- **Plan edited after cutting started**: allowed while in progress. Entries keep their labels; new entries validate against the current plan. A removed label with data shows with Plan 0 and an "extra size" mark. The batch total follows the new sum (confirm dialog). A worker whose form was loaded before the edit gets the DB message and reloads the form.
- **Batch with no plan** (only legacy batches; new ones always have a plan): worker forms, office entry, reports, pay: identical to today. Trigger refuses sizes for them, so no half-states.
- **Plan added mid-run**: earlier END rows have no sizes; they show as Unsized, later ones sized. Fine.
- **Partial packing / several END rows**: all END rows are summed, same as `dispatch_availability`. A batch can have several accepted ENDs per department from different workers, or resubmissions.
- **Existing quirk, out of scope**: as the code reads today, a denied or reprocessed END keeps its `department_entries` row and the worker's resubmission adds another, so totals (and now sizes, equally) can count both. Reconcile agrees with the total on purpose. Raise a separate BUG if the owner wants denied rows excluded (Owner answer 1.).
- **Alter / rework routing**: Quality Final `alter` sends a bundle back and does not reopen a department (known scope cut in plan.md section 4.2). Sizes are counted only at END rows, so re-checked pieces are never double counted. Rework changes no size field.
- **Deleted entries**: `deleteDepartmentEntryAndRestock` removes the row, sizes go with it, and reconcile recomputes. Nothing stored to fix.
- **Pause**: entry inserts blocked by the existing trigger; plan edits blocked by `validate_batch_size_plan`. Accepting an already filed END keeps working (UPDATE only), as today.
- **Offline / stale app**: a cached old bundle sending a plain END for a batch that has a plan gets "Enter pieces by size". Mitigation is rollout order, not code.
- **Over-cut, size not in plan, 0 in a size**: over is allowed and flagged; unknown label refused; 0 allowed.
- **Pack Ratio on a legacy batch that later gets a plan**: adding the plan is refused while the existing ratio has a label not in the new plan ("Fix the Pack Ratio first"); the trigger on `batch_pack_ratios` covers every later change.
- **QF or Packing before any sized cutting row** (e.g. cutting entered through the office as panels): `batch_size_actuals` returns 0 cut, so the grid falls back to plan quantities. Reconcile shows Cut as Unsized.

## Migrations and rollout (Test then Live)
Timestamps reserved after `20261204000000`. Apply to Test (`sngupbpnojvvgvqarcgc`) only, never Live in these sessions.
1. `20261205000000_batch_size_plan.sql`: column, `validate_batch_size_plan` (incl. NOT NULL on insert), `validate_pack_ratio_sizes`.
2. `20261205010000_entry_size_validation.sql`: `validate_entry_sizes` on `department_entries`, `batch_size_actuals()`.
3. `20261205020000_office_entry_sizes.sql`: `submit_office_entry` with `sizes` passthrough.
4. Regenerate `src/integrations/supabase/types.ts` from Test after (1) and again after (3) if the RPC signature changed (it should not; `_rows` is JSONB).

Live rollout (separate, on the owner's go; track in `progress.md`):
1. Apply 1, 2, 3 to Live. Existing batches have no plan, so their checks stay inert. **From this moment the old front end cannot create batches** (it sends no `size_plan`), so step 2 follows straight after.
2. Deploy the front end (Vercel) with the grid, editors and reconcile.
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
- plan insert: no plan refused; sum = total OK; sum != total refused; clearing a plan refused; pack ratio with a non-plan label refused, with a plan label (other case) accepted; removing a plan label used by the pack ratio refused; duplicate "xl"/"XL" refused; qty 0 refused; 31 sizes refused; batch without plan unaffected.
- worker END: with plan and no `sizes_completed` refused; sizes sum mismatch refused; unknown label refused; matching sum accepted; `sizes_*` on a START row or a non-size department refused; QF `sizes_wasted` vs `quantity_wasted`.
- office slip: QF/Packing row with sizes accepted; row without sizes accepted (Unsized); wrong sum refused; owner accept (`resolve_office_entry`) still stamps pay and does not trip the trigger; cost = rate x `quantity_completed` unchanged.
- pause: `set_batch_paused` then plan UPDATE refused and END insert refused; resume, both work. Completed batch plan UPDATE refused.
- `batch_size_actuals` as a worker returns cut / rejected / packed per label matching the entries; as a client returns nothing / is refused.
- office QF/Packing row without sizes on a planned batch refused; office Cutting row without sizes accepted.
- aggregate: per-size sums over the batch equal `sum(quantity_completed)` for sized rows.
Manual (browser, `dev-test` port 8081): desktop and 375px for New Batch with 3 colours, worker END in roman-ur and Urdu RTL, Manager Entry packing row with sizes, reconcile on a short batch.

## Staff Helper knowledge base (`supabase/functions/staff-assistant/kb.ts`)
- Batches: replace the "Sizes: a batch holds only its total quantity..." bullet with how sizes work (required on New Batch, old batches without sizes keep working; "Add another batch" copies sizes; quantity becomes the sum; edit sizes on batch detail while in progress; no breakdown = totals as before; Pack Ratio is separate).
- "Worker: logging work": at END for Cutting, Quality Final and Packing a size grid appears on batches with sizes (prefilled from the plan; change only what differs; rejects at Quality Final).
- Manager Entry bullet: Quality Final and Packing rows must give sizes on batches with sizes; Cutting rows do not.
- Pack Ratio: on a batch with sizes it picks from the batch's sizes.
- Dispatch and Batch detail: the size report (Plan / Cut / Reject / Packed / Difference), when red shows, what Unsized means.
- Pipeline Status: "Sizes short" chip.
Deploy the function with the Live rollout.

## Sessions (one item per session; owner chose Sonnet 5.5 medium for all, run in a worktree)
Each session ends with `npx tsc --noEmit`, lint on touched files, `npm test`, a push of the branch, and a dated `progress.md` entry. Migrations to Test only.

| # | Session | Files | Done when |
|---|---|---|---|
| 1 | DB: batch size plan + pack ratio rule | `supabase/migrations/20261205000000_batch_size_plan.sql`, `scripts/verify-size-tracking.cjs` (plan, pack ratio, pause cases), regenerated `types.ts` | Applied on Test; verify script plan/pack-ratio/pause cases all PASS; existing batches unchanged (no plan). |
| 2 | Admin: plan editor, New Batch, edit sizes, Pack Ratio picker | `src/lib/sizes.ts`, `src/components/admin/SizePlanEditor.tsx`, `BatchManagementPage.tsx` (New Batch, detail "Edit sizes", Pack Ratio dialog), `src/test/sizes.test.ts` | 3 colours with sizes created in one dialog (copy works, quantity = sum); a batch without sizes cannot be created; edit sizes on an in-progress batch; Pack Ratio offers plan labels; 375px checked; vitest green. |
| 3 | DB: entry size validation + `batch_size_actuals` | `20261205010000_entry_size_validation.sql`, extend verify script (END cases, accept path, actuals RPC, aggregate) | Every worker-END and actuals case in Tests passes on Test; a batch without plan accepts today's payloads untouched. |
| 4 | Worker UI: size grid at END (prefill from `batch_size_actuals`) | `SizeGrid.tsx`, `EndConfirmationForm.tsx`, `departmentEntries.ts` (`submitEndForVerification` payload), `DepartmentEntryDetailDialog.tsx`, `admin/InboxPage.tsx` line, `src/i18n/translations/*.json`, `src/test/end-pay.test.ts` | On Test as a worker: Cutting, QF and Packing ENDs save with sizes; a plan-less batch saves as before; grid usable at 375px in Roman Urdu and Urdu RTL; pay on the accepted END unchanged. |
| 5 | Reconcile report | `src/lib/sizeReconcile.ts`, `SizeReconcileTable.tsx`, `BatchManagementPage.tsx` detail section, `DispatchPage.tsx` report, `src/test/size-reconcile.test.ts` | Short and over cases show correct colours on Test data; no-plan batch shows the prompt; dispatch report shows the same numbers as the batch detail. |
| 6 | Manager Entry sizes (required for QF/Packing on planned batches) | `20261205020000_office_entry_sizes.sql`, `officeEntry.ts`, `ManagerEntryPage.tsx`, `src/test/office-entry.test.ts`, verify script office cases | QF and Packing slips on a planned batch need sizes; owner accept still pays rate x done; Cutting slips unchanged. |
| 7 | Wrap-up (Opus high review before ship) | `BatchPipelineStatusPage.tsx` "Sizes short" chip, `kb.ts`, `docs/TESTING-CHECKLIST.md` (new IMP row + new BUG row for denied/reprocessed END rows counted in totals), `progress.md`, `plan.md` | One Opus-high review of the full diff done; checklist row added; pending Live steps listed in `progress.md`; owner decides Live rollout. |

Order is 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7. Sessions 2 and 3 are independent of each other once 1 is applied. Sessions 4 and 5 need 3 and 2; 6 needs 3 and 4's `SizeGrid`.

## Owner answers (2026-12-04, final)
1. Cutter END "Completed" = **garments**. Office cutting slips (panels) take no sizes and show as Unsized.
2. Sizes **mandatory** on every new batch (DB-enforced). The owner deletes and re-adds existing batches that have no logged work.
3. Manager Entry Quality Final / Packing: **sizes required** on planned batches, same as batches. Cutting slips: none.
4. Prefill: **whatever gives integrity** → upstream actuals through `batch_size_actuals()` (Quality Final from cut, Packing from cut − rejected − packed), plan as fallback.
5. Difference = **Plan − Packed**.
6. Plan edits **only while in progress**.
7. Labels: unique ignoring case, 1–12 chars, free text, max 30.
8. Editing a plan **changes the batch total**, with a confirm dialog.
9. Over-cut / over-packed: **allowed, amber**.
10. Pack Ratio **must match the plan's labels** (DB trigger + picker).
11. Denied / reprocessed END rows: **separate BUG**, logged in session 7, not fixed here.
12. Report on batch detail and Dispatch, **plus the Pipeline Status "Sizes short" chip**.

## Left out on purpose
- Sizes at any department between Cutting and Quality Final, per-size bundles, per-size dispatch, per-size pay or rates.
- Size data in the client portal or on QR labels.
- Sizes on office Cutting slips (panel counts).
- Importing the paper sheet (CSV/photo). The "Paste sizes" field covers the labels; quantities are typed.
- Prefilling a batch's quantity from `orders.color_breakdown` (possible later: colour lines already exist per order).

## Status log
## 2026-12-04 18:10 — Session 1: DB batch size plan + pack ratio rule (done, Test only)
- Migration `20261205000000_batch_size_plan.sql` applied to Test: `production_batches.size_plan`, trigger `validate_batch_size_plan`, trigger `validate_pack_ratio_sizes`. `types.ts` updated with the new column only (hand-added: the newer CLI generator rewrote unrelated types, so its full output was not used).
- `scripts/verify-size-tracking.cjs`: 36 PASS, 0 FAIL on Test (insert, update, pack ratio, legacy, pause, completed/cancelled status-only updates).
- Choices where the plan was silent: (1) on UPDATE the trigger returns early when neither `size_plan` nor `total_quantity` actually changed, so same-value writes and status-only updates (pause, resume, complete, cancel) never hit the in-progress rule; (2) a legacy batch (plan NULL before and after) keeps `total_quantity` free in any status, as today; (3) labels are stored trimmed and pack ratio keys are rewritten to the plan's spelling; (4) a non-integer or non-number `qty` is refused; (5) pack ratio messages: plan edit that drops a used label says "Remove it from the Pack Ratio first", adding a plan to a legacy batch with a stray label says "Fix the Pack Ratio first".
- Expected breakage until session 2: the current New Batch dialog and `scripts/seed-mock-data.ts` insert batches without `size_plan` and are now refused. Older verify scripts that insert batches (`verify-office-entry.cjs`, `verify-manager-tracking-insert.cjs`, others) need a `size_plan` added to their throwaway batch inserts; not changed in this session.

## 2026-12-04 18:30 — Session 2: Admin plan editor, New Batch, edit sizes, Pack Ratio picker (done, no migration)
- `src/lib/sizes.ts` (pure helpers, rules as the DB trigger), `src/test/sizes.test.ts`, `src/components/admin/SizePlanEditor.tsx` (label + qty rows, "Paste sizes" field with a Fill button / Enter, add / remove, live total).
- `BatchManagementPage.tsx`: New Batch rows hold `sizes`; Quantity is a read-only sum; "Add another batch" copies sizes and quantities (style cleared); Create disabled until every row is valid; still one insert. Batch detail "Sizes" section (legacy: "No size breakdown" + "Add sizes"; planned: simple read-only list, marked for the session 5 `SizeReconcileTable`; "Edit sizes" only while in progress with `batches.update`). Edit dialog: confirm when the total changes, one UPDATE of `size_plan` + `total_quantity`, DB errors as toasts. Pack Ratio dialog: select of plan labels on planned batches, free text on legacy.
- Insert paths fixed: `scripts/seed-mock-data.ts`, `scripts/verify-office-entry.cjs`, `scripts/verify-user-management.cjs`, `src/pages/admin/RfqInbox.tsx` (RFQ to Batch). `verify-manager-tracking-insert.cjs` never inserted batches (only selects one), unchanged.
- Choices: (1) RFQ conversion first created a one-size "ALL" batch; superseded in session 7 (conversion now creates the order only); (2) "Add sizes" on a legacy batch uses the same dialog, and the confirm appears only if the total changes; (3) Paste sizes keeps quantities already typed on the same row position; (4) the worktree could not use the local branch name `feature/size-tracking` (held by another worktree), so work was done on `size-tracking-s2` and pushed to `origin/feature/size-tracking`.
- Not checked in a browser (no login available to the agent): New Batch at 375px, edit sizes, Pack Ratio picker need a manual pass on `dev-test`.

## 2026-12-04 19:10 — Session 3: DB entry size validation + batch_size_actuals (done, Test only)
- Migration `20261205010000_entry_size_validation.sql` applied to Test: trigger `validate_entry_sizes` (BEFORE INSERT OR UPDATE OF payload on `department_entries`) and RPC `batch_size_actuals(_batch_id)` (SECURITY DEFINER, STABLE, `search_path = public`, EXECUTE revoked from anon/PUBLIC, granted to authenticated; inside, admin / `batches.view` via `has_any_permission` / worker only, others get "Not allowed"). `types.ts` hand-edited with the RPC only.
- How rows are identified: END = `department_entries.stage = 'end'`; office row = `payload.office_entry = true`; pending office row = office row without `payload.accepted = true` (same as `isPendingOfficeRow`); the actuals RPC excludes those. Keys: cutting/packing `sizes_completed` vs `quantity_completed`, quality_final `sizes_wasted` vs `quantity_wasted`.
- `scripts/verify-size-tracking.cjs`: 89 PASS, 0 FAIL on Test (session 1 cases plus END cases, office rows, accept path, office RPC cutting accept pays 2 x 40, actuals as worker / manager / client / anon, pending office row excluded, aggregate sums, pause). `verify-office-entry.cjs` 28 PASS, `verify-manager-tracking-insert.cjs` 4 PASS.
- Choices where the plan was silent: (1) sizes on an office Cutting row are refused ("count panels") as well as optional; (2) the UPDATE re-check also runs if department, stage or batch changed; (3) a missing `quantity_*` counts as 0 against the sizes sum; (4) the wrong size key for a department (e.g. `sizes_wasted` on cutting) is refused.
- Expected on Test until sessions 4 and 6: the current worker END form cannot submit Cutting/Quality Final/Packing END rows for planned batches (no sizes sent, "Enter pieces by size"), and `submit_office_entry` cannot create Quality Final / Packing slips on planned batches (session 6 adds sizes). Cutting office slips and plan-less batches work as before.
- The verify script uses `client1@mock.enen.test` as the client user.

## 2026-12-04 18:35 — Session 4: Worker UI size grid at END (done, no migration)
- `SizeGrid.tsx` (rows in plan order, 48px -/+ buttons, typeable number, amber edge on changed rows, footer Total / Plan / Available, scrolls inside the card, logical spacing, labels and numbers kept LTR). `EndConfirmationForm.tsx`: for cutting / quality_final / packing on a planned batch reads the plan, calls `batch_size_actuals`, prefills (cutting from plan; QF rejects 0 and completed = cut total - rejects, plan total if nothing cut by size; packing cut - rejected - packed floor 0, plan qty per size without cutting data). Completed / wasted become the grid sums (QF completed stays editable and follows cut - rejects until typed over). Submit writes `sizes_completed` / `sizes_wasted` (all labels incl. zeros); `submitEndForVerification` takes `sizes` and puts them in the inbox payload. A DB refusal mentioning size/plan shows the translated "plan changed" toast and reloads the grid. Plan-less batches: form as before.
- Readers: `DepartmentEntryDetailDialog.tsx` and admin `InboxPage.tsx` (END verification card) use `formatSizes`. i18n `factory.forms.sizes.*` in en / ur / roman-ur (needs the native-speaker pass).
- Tests: `end-pay.test.ts` extended (sizes do not change piece count or cost; `sizes_*` not in `PIECE_COUNT_KEYS` / `REPORT_NUMERIC_KEYS`). `npm test` 129 pass; `tsc` clean; verify script 89 PASS 0 FAIL.
- Not checked in a browser (no worker session or batch with an open department set up by the agent): grid at 375px in Roman Urdu and Urdu needs a manual pass on `dev-test`.
- Choices: (1) no new Save-disabled state on sum 0, the existing "enter completed or wasted" check is reused with sizes wording; (2) plan-changed detection is a regex on the DB message (size|plan); (3) if reading plan/actuals fails, the form shows an error toast and falls back to the plain form (the DB then refuses a planned batch).

## 2026-12-04 19:00 — Session 5: Reconcile report (done, no migration)
- `src/lib/sizeReconcile.ts`: pure `reconcileSizes(plan, entries, deptStatuses)` and `sizesShort(result)` (for session 7's chip). Rows = END rows of cutting / quality_final / packing minus `isPendingOfficeRow`; plan order then extra labels; Unsized per department (total minus sized sum) only when non-zero; totals row.
- "Closed" = a `batch_department_status` row for the department with `status = 'closed'` and no `skip_reason` (a skipped stage is not a real close, so no false red). Red Cut only when Cutting closed and Cut < Plan; red Difference only when Packing closed and Packed < Plan; over-plan amber; nothing coloured otherwise (empty cells show a dash).
- `SizeReconcileTable.tsx` fetches the batch's END rows and stage status itself (props: `batchId`, `plan`), horizontal scroll inside the card. Used in the batch detail Sizes section (replaces the read-only list; Edit / Add sizes kept) and in the Dispatch batch report (plan read from `production_batches.size_plan`; dispatch logic untouched).
- `src/test/size-reconcile.test.ts`: 9 cases. `npm test` 138 pass; `tsc` clean; verify script all PASS on Test.
- Not checked in a browser (no login available to the agent): table at desktop and 375px needs a manual pass on `dev-test`.

## 2026-12-04 18:50 — Session 6: Manager Entry sizes (done, Test only)
- Migration `20261205020000_office_entry_sizes.sql` applied to Test: `submit_office_entry` replaced starting from the definition in `20261128010000_office_entry_hardening.sql` (latest; nothing newer). Only change: END payload gets `sizes_completed` (packing) or `sizes_wasted` (quality_final) from the row's `sizes`; other departments (Cutting included) never get sizes, passed ones are ignored. Signature unchanged, so `types.ts` untouched. `resolve_office_entry` unchanged.
- `officeEntry.ts`: `OfficeRow.sizes?`, `validateOfficeSlip({ planned })` requires sizes for QF/Packing on a planned batch with sum = wasted (QF) / completed (Packing); Cutting rows with sizes refused. `office-entry.test.ts` +4 cases.
- `ManagerEntryPage.tsx`: per-row compact `SizeGrid` (new `compact` prop) for QF/Packing on a planned batch, prefilled like the worker form from `batch_size_actuals` (Packing = available per size, QF = zeros); Packing "Pieces done" / QF "Wasted" are read-only sums; plan-less batches and Cutting unchanged.
- Verify on Test: `verify-size-tracking.cjs` 102 PASS 0 FAIL (13 new office cases), `verify-office-entry.cjs` 28 PASS, `verify-manager-tracking-insert.cjs` 4 PASS. `npm test` 142 pass; `tsc` clean.
- Choices: (1) the RPC silently drops `sizes` on Cutting rows (the client validator refuses them first); (2) Packing prefill puts the full available count on every new row, so a slip with several workers needs the rows edited down (same prefill as the worker form); (3) a QF row's "Pieces done" stays typed by hand.
- Not checked in a browser (no login available to the agent): Manager Entry packing/QF grids need a manual pass on `dev-test`.

## 2026-12-04 20:00 — Session 7: wrap-up (done, no migration; review still to run)
- `BatchPipelineStatusPage.tsx`: amber "Sizes short" chip in the batch cell (mobile card: next to Low stock) using `reconcileSizes` + `sizesShort`. One extra query for END rows of cutting / quality_final / packing for planned batches only; `size_plan` added to the batches select and `skip_reason` to the status select. Plan-less batches get no chip.
- `RfqInbox.tsx`: owner decision 2026-12-04, converting an RFQ creates the order only and never a batch (the session 2 "ALL" one-size batch insert is removed; toast says "Order Created!"). Batches are made with New Batch. No "ALL" size fallback remains.
- `pipelineStatus.ts`: `StageStatusRow` gained optional `skip_reason`, so the Pipeline chip passes typed rows to `reconcileSizes` (no cast).
- `kb.ts` updated per the owner answers (Sizes bullet replaced; worker END grid; Manager Entry; Pack Ratio; size report; Pipeline chip; RFQ conversion). Not deployed.
- `docs/TESTING-CHECKLIST.md`: IMP-30 (size tracking retest steps) and BUG-21 (denied / reprocessed END rows counted in totals and sizes).
- Live rollout still pending (owner decides): (1) apply migrations `20261205000000`, `20261205010000`, `20261205020000` on Live in order; (2) deploy the front end; (3) deploy `staff-assistant`; (4) create the first sized batch only after workers' apps have refreshed; (5) the old front end cannot create batches once migration 1 is on Live (size plan required), so migration 1 and the front end go together.
- Not checked in a browser across sessions 2 to 7: New Batch at 375px, edit sizes, Pack Ratio picker (S2); worker END grid at 375px in Roman Urdu and Urdu RTL (S4); reconcile table desktop and 375px (S5); Manager Entry QF / Packing grids (S6); Pipeline Status chip (S7).

## 2026-12-04 19:30 — Review fixes (done, Test only)
- Migration `20261205040000_size_tracking_review_fixes.sql` applied to Test (planned name `...030000` collided with `20261205030000_accessories_stage.sql`, already applied on Test from another branch, so this one is `...040000`). Adds RPC `batch_dept_totals(_batch_id)` (END rows, pending office rows excluded; completed / wasted per cutting, quality_final, packing; same access rule as `batch_size_actuals`, which is unchanged); replaces `validate_batch_size_plan` (refuses a plan update that drops or only re-cases a label used in `sizes_completed` / `sizes_wasted`: "Size X already has work logged; keep it"); new AFTER trigger `sync_pack_ratio_case` re-saves the Pack Ratio rows after a plan change so a case-only rename rewrites the ratio keys.
- Prefills are now the REMAINING amount (pure `remainingStart` / `leftoverSizes` in `sizes.ts`, shared by the worker form and Manager Entry): cutting = plan - cut (floor 0); QF rejects 0, completed = cut total - QF completed - QF rejected (floor 0); packing = cut - rejected - packed. Manager Entry: a new row (also "Add all listed") gets the remaining minus what earlier rows hold, so the first row takes the rest and later rows 0.
- `sizeReconcile`: Cut red/amber suppressed when cutting has unsized pieces, Difference red/amber when packing has unsized pieces (`cutUnsized`, `packUnsized`); `sizesShort` follows.
- Seed: cutting / quality_final / packing END payloads carry `quantity_*` and `sizes_*` consistent with the plan (not run: see report). Pipeline Status END-row query paged with `.range()` and ordered by id; a failed read logs and shows no chip. EndConfirmationForm and Manager Entry keep quantity inputs, Add row and Save disabled with a loader until plan + actuals are read. Worker form treats only "not in this batch's size breakdown" as plan changed (reload); other errors show as is and keep the input. Dispatch `loadReport` ignores out-of-order replies (ref compared with the requested id, covers `reportPlan`).
- Verify on Test: `verify-size-tracking.cjs` 115 PASS 0 FAIL (13 new), `verify-office-entry.cjs` 28 PASS, `verify-manager-tracking-insert.cjs` 4 PASS. `npm test` 149 pass, `tsc` clean, build ok.
- Live rollout: this migration goes after `20261205020000` (and must not reuse the `...030000` version).
