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
