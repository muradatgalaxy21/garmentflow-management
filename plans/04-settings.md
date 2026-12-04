# 04 — Settings for every profile type

Decided with the owner on 2026-11-30. Every profile (admin, staff, manager, worker, client) gets a Settings page. Admin gets the largest one. Nobody except admin can reach org-wide or security settings, and that is enforced in the database (RLS / SECURITY DEFINER / edge functions), not only by hiding UI.

## Owner decisions

| Topic | Decision |
|---|---|
| Branches | Base branch `feature/settings`. Each worktree branches off it and merges back into it. One PR `feature/settings` → `main` at the end. |
| Admin org sections | All four: Company & branding, Notifications & email, Security & access, Factory defaults. |
| Worker phone | Workers cannot change their own phone (it is their login). Shown read-only, "ask admin". |
| Email+password accounts (client, staff, manager, admin) | Can change own password and own email. Both need the current password; email change needs the confirm link. |
| Admin edits people | Admin can edit name / email / phone of workers, staff, managers and clients. Holders of `employees.update` may rename workers/staff/managers and `clients.update` may rename clients, but only admin changes a login email/phone (review fix 2026-11-30, takeover guard). Never other admins. |
| Removing an account | **Deactivate, keep history**: login blocked, hidden from lists and pickers, name stays on past entries and payroll, can be restored. Admin only. Needs a 6-digit passcode emailed to the fixed **owner email** (`app_settings.owner_email`). |
| Owner email | Seeded from the existing admin-signup approver address. Changing it needs a code sent to the *current* owner email. Never writable from the browser (trigger `guard_app_settings`). |
| Environments | Build and verify on **Test** (`sngupbpnojvvgvqarcgc`) only. Live is a separate, explicit step after the final PR. |

## Foundation (done on `feature/settings`, commit "Settings foundation")

- Migration `20261130000000_settings_foundation.sql`
  - `user_settings` (one row per user): `language` (`en`/`ur`/`roman-ur`/NULL), `text_size` (`normal`/`large`), `email_notifications`, `muted_kinds text[]`. RLS: own row read/insert/update; admin reads all. Nothing in it grants access.
  - `app_settings` (single row, `id = true`): company fields, notification toggles, `owner_email`, `client_code_expiry_days`, `default_worker_language`, `low_stock_default`, `staff_helper_enabled`, `updated_by/at`. RLS: admin SELECT/UPDATE only, no INSERT/DELETE.
  - `guard_app_settings` trigger: browser updates can never change `owner_email`; stamps `updated_by`.
  - `public_app_settings()` RPC: harmless subset (company info, default worker language, Staff Helper switch) for any signed-in user.
- `src/lib/settings.ts`: `fetchMySettings`, `saveMySettings` (upsert), `fetchPublicAppSettings`, `UNMUTABLE_KINDS`.
- `src/components/settings/AccountSecurityCard.tsx`: change password / change email (current password required). Hidden for phone-only accounts.
- Routes + shells: `/admin/settings` (tabs "My account" for all, "Organization" admin only; sidebar group "Account"), `/factory/settings`, `/client-portal/settings`.
- `src/integrations/supabase/types.ts`: new tables/RPC added by hand. Regenerate from Test once the migration is applied.

## Worktrees (all Sonnet 5.5 @ medium, all branch off `feature/settings`)

| # | Sub-plan | Branch | Owns (only these sessions edit these files) |
|---|---|---|---|
| A | [04a Admin org settings](04a-settings-admin.md) | `settings/admin-org` | `src/components/settings/admin/**` (except `OwnerEmailCard.tsx`), `supabase/functions/{send-notification-email,issue-client-code,notify-department-closed,daily-summary,staff-assistant/index.ts}`, `AdminLayout.tsx`, batch QR card print, `InventoryPage` reorder default, migration `20261130010000_*` |
| B | [04b Back-office personal settings](04b-settings-backoffice.md) | `settings/backoffice` | `src/components/settings/PersonalSettings.tsx` and new files under `src/components/settings/personal/**` |
| C | [04c Worker settings](04c-settings-worker.md) | `settings/worker` | `src/pages/factory/SettingsPage.tsx`, `FactoryLayout.tsx`, `src/i18n/**` (incl. `LanguageContext.tsx`), migration `20261130030000_*` if any |
| D | [04d Client settings](04d-settings-client.md) | `settings/client` | `src/pages/portal/SettingsPage.tsx`, `ProfilePage.tsx`, `PortalLayout.tsx`, migration `20261130040000_*` if any |
| E | [04e Admin user management](04e-user-management.md) | `settings/user-mgmt` | `EmployeesPage`, `WorkerDetailPage`, `ClientsPage`, worker pickers (`ManagerEntryPage`, batch assignment), `ProtectedRoute`, `useAuth.ts`, new edge functions `admin-manage-user` + `owner-passcode`, `src/components/settings/admin/OwnerEmailCard.tsx`, `src/test/permissions.test.ts`, migration `20261130020000_*` |

Files no session edits (integration step does them): `src/App.tsx`, `src/integrations/supabase/types.ts` (hand-add if you must, it gets regenerated), `progress.md`, `plan.md`, `supabase/functions/staff-assistant/kb.ts`, `docs/TESTING-CHECKLIST.md`.

### Rules for every worktree session
1. Branch off `feature/settings`; PR back into `feature/settings` (not `main`).
2. Edit only the files your row owns. Need something outside it? Stop and say so in your report instead of editing.
3. Migrations: apply to **Test only** (`sngupbpnojvvgvqarcgc`), never Live. Use your reserved timestamp. If you cannot reach the Test DB, write the migration, say so, and continue with UI.
4. Every setting you ship must actually change behaviour. If wiring one is out of reach, leave it out and note why. No dead toggles.
5. Security lives in the DB/edge function. UI hiding is extra, never the guard.
6. Log your work in the **Status log** section of your own sub-plan (dated `## YYYY-MM-DD HH:MM`), not in `progress.md`.
7. Before finishing: `npx tsc --noEmit`, `npm run lint` on touched files, `npm test`. Verify in the browser against Test (`dev-test` launch config, port 8081) at desktop and 375px.
8. No Claude/AI attribution anywhere (commits, PRs, comments).

## Integration (main session, after all five merge)
1. Merge order: B, C, D, A, E (A and E touch the Security tab last).
2. Mount `OwnerEmailCard` inside Admin › Organization › Security.
3. Regenerate `types.ts` from Test; `tsc`, lint, tests.
4. Update `staff-assistant/kb.ts` (settings + user management), `progress.md`, `plan.md`, testing checklist.
5. One Opus-high review of the whole `feature/settings` diff, then PR → `main`.
6. Live rollout (separate, on owner's go): migrations `20261130*`, deploy edge functions `admin-manage-user`, `owner-passcode`, and the changed ones.

## Left out on purpose
- Dark mode / theme: no theme provider yet and many pages hard-code colours. Add when asked.
- Currency / fiscal year: the app is PKR-only and finance uses calendar-month periods. Add when a second currency or FY reporting is needed.
- Two-factor auth for admin: Supabase MFA is a separate project; the owner passcode covers the dangerous action for now.
