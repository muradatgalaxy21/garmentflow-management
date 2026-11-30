# 04b — Back-office personal settings (worktree B, branch `settings/backoffice`)

Master: [04-settings.md](04-settings.md). Read its rules first.

Admin › Settings › **My account** tab, seen by admin, staff and managers (`src/components/settings/PersonalSettings.tsx`; put extra pieces in `src/components/settings/personal/`). Personal only — nothing here can change pay, permissions, roles, departments or anyone else's data.

## Cards
1. **Profile** — full name, phone (editable; same zod rules as the client profile page). Read-only: role (Admin/Manager/Staff), employee ID, department. The `guard_profile_department` trigger already blocks pay/HR fields; do not send them.
2. **Sign-in & security** — existing `AccountSecurityCard` (password + email change). Add "Sign out on all devices" (`supabase.auth.signOut({ scope: "global" })`, confirm dialog).
3. **Notifications** — email notifications on/off (`user_settings.email_notifications`) and per-kind mute for the kinds this user can receive (`new_rfq`, `new_order`; `permission_change` shown locked "always sent"). Saves via `saveMySettings`. The sending side is wired by worktree A.
4. **My access** — read-only list of the user's permissions grouped like `SECTIONS` in `src/lib/permissions.ts` (admin: "Full access"). Helps staff know what they can do; "ask an admin to change".

## Not here
- Language: the admin portal is English-only by design.
- Anything org-wide (that is worktree A).

## Verification
- Staff/manager can edit own name/phone; `wage_type`, `base_salary`, `department` stay unchanged even if sent.
- Notification prefs persist across reloads.
- 375px layout works.

## Status log

## 2026-11-30 16:00
- Built `PersonalSettings` with four cards under `src/components/settings/personal/`: `ProfileCard` (name/phone editable, role/employee ID/department read-only; update sends only `full_name` + `phone`), `SignOutAllCard` (global sign-out behind confirm dialog; sits beside the existing `AccountSecurityCard`), `NotificationsCard` (email on/off + per-kind mute via `saveMySettings`; kinds shown only if user has `rfqs.view` / `orders.view`; `permission_change` locked on), `MyAccessCard` (read-only grants grouped like `SECTIONS`; admin = "Full access").
- Checks: eslint clean on `src/components/settings`; `npm test` 107/107; `tsc` shows 6 errors, all in files not touched here (`unratedWork.ts`, `AdminDashboard.tsx`, `AdminAuthPage.tsx`, an existing `department_entries` insert).
- **Not done: browser verification as staff/manager (desktop + 375px).** Could not sign in: the Test mock password lives in `.env.staging` (`MOCK_PASSWORD`) and reading it was denied, and the browser pane was hidden (0x0 viewport). Also unconfirmed: that `user_settings` exists on Test (foundation migration not applied by this session). Retest list: edit name/phone as staff and manager; confirm `department`/pay unchanged; toggle notifications, reload, values persist; 375px layout; sign out everywhere.

## 2026-11-30 17:30
- Verified on Test in browser as `staff@mock` and `manager@mock`: all four cards render; My access lists real grants; role shows Staff/Manager; staff edited phone and it saved, `department` stays unchanged when sent; no horizontal overflow at 375px. Fixed a flash of "No extra permissions"/wrong role while auth loads.
- **Blocker:** `public.user_settings` does not exist on Test ("Could not find the table"), so notification prefs persistence is untested. Needs foundation migration `20261130000000` applied to Test by the main session; then retest toggles + reload.

## 2026-11-30 18:00
- `user_settings` now on Test. Verified: manager email on/off saved and persisted across reload (restored after); staff `new_rfq` mute saved as `muted_kinds=['new_rfq']`, then unmuted; kinds shown follow permissions (manager: only the locked Permission changes row; staff: RFQ, order, locked row); 375px no overflow. Prefs restored to defaults. Blocker cleared.
