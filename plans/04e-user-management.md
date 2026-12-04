# 04e — Admin user management (worktree E, branch `settings/user-mgmt`)

Master: [04-settings.md](04-settings.md). Read its rules first.

Admin (and permission holders, see reach) can edit any worker / staff / manager / client's **name, email, phone**, and admin can **deactivate** (remove) and restore accounts. Deactivation needs a passcode emailed to the owner email.

## Reach (same as today's profile RLS)
| Caller | Can edit name/email/phone of | Can deactivate / restore |
|---|---|---|
| Admin | workers, staff, managers, clients (never other admins, never self) | yes, with owner passcode |
| `employees.update` holder | workers, staff, managers (not admins, not clients, not self) | no |
| `clients.update` holder | clients | no |

## Database (migration `20261130020000_*`, Test only)
- `profiles.deactivated_at TIMESTAMPTZ`, `profiles.deactivated_by UUID`.
- `owner_action_codes`: id, purpose (`deactivate_user` / `change_owner_email`), target (user id or new email), code hash (never store plain), requested_by, expires_at (10 min), used_at, attempts. RLS on, no browser policies (service role only).
- Trigger on `auth.users` email/phone change → copy to `profiles.email` / `profiles.phone`, so self email change (AccountSecurityCard) and admin edits stay in sync.
- Hide deactivated people: worker pickers, assignment lists, Manager Entry, Employees/Clients default lists (with a "Show removed" filter). Past entries, payroll and reports keep showing their name.

## Edge functions
- `admin-manage-user` (service role inside, caller JWT checked against the reach table above):
  - `update`: name / email / phone. Email and phone validated (phone with `src/lib/phone.ts` rules, E.164). Changes auth user (`auth.admin.updateUserById`) and profile. Duplicate email/phone → clear error.
  - `deactivate`: admin only + valid unused unexpired passcode for this target. Bans the auth user (long `ban_duration`), signs out all sessions, sets `deactivated_at/by`. Blocks deactivating the last admin / self / any admin.
  - `restore`: admin only, unbans and clears `deactivated_at`.
- `owner-passcode`: admin only. `request {purpose, target}` → 6-digit code, hashed, emailed via Resend to `app_settings.owner_email` (for `change_owner_email`: to the **current** owner email) with who asked and for what. `confirm_owner_email {code, new_email}` → service role updates `app_settings.owner_email`. Max 5 attempts per code, rate limit requests.

## UI
- Employees list / Worker detail / Clients: "Edit details" dialog (name, email, phone) shown by the same reach rules; "Remove" (admin only) → confirm dialog explains "login blocked, history kept" → "Code sent to owner email" → enter code → done. Removed users get a "Removed" badge and a "Restore" action.
- `src/components/settings/admin/OwnerEmailCard.tsx`: show current owner email, "Change" → enter new email → code sent to current owner → enter code → saved. (Integration mounts it in Admin › Organization › Security.)
- `ProtectedRoute` / `useAuth`: a deactivated profile is signed out with a message "Your account was removed. Contact En En Garments." (ban already blocks new logins; this covers live sessions).

## Tests
- `src/test/permissions.test.ts`: reach table cases (no new permission keys).
- `scripts/verify-user-management.cjs` against Test: staff with `employees.update` can rename a worker but not a client/admin; nobody can deactivate without a valid code; wrong code x5 locks; deactivated worker cannot sign in; history rows intact; restore works.

## Status log

## 2026-11-30 15:50
Built and verified on Test (`sngupbpnojvvgvqarcgc`). Not applied to Live.
- Migration `20261130020000_user_management.sql` applied to Test (via `supabase db query`, history marked with `migration repair`): `profiles.deactivated_at/by` (browser can never change them, trigger `guard_profile_deactivation`), `owner_action_codes` (RLS on, no policies), SQL functions `issue_owner_code` (3 per 10 min) / `consume_owner_code` (single use, 5 attempts then locked) / `deactivate_user_account` (also ends sessions) / `restore_user_account`, sync trigger `auth.users` email/phone -> `profiles`, trigger blocking new `department_entries` for a removed worker. Codes are stored as salted sha256 (not keyed; see `ponytail:` note in the migration).
- Edge functions `admin-manage-user` (update / deactivate / restore) and `owner-passcode` (request / confirm_owner_email), deployed to Test only. Shared code in `supabase/functions/_shared/ownerCode.ts`.
- Phone rule: for phone-login accounts (workers) the phone edit changes the login; for email accounts it is a contact number on the profile only. An email login cannot be blanked.
- UI: `EditContactDialog`, `RemoveUserDialog` (`src/components/users/`), `OwnerEmailCard` (not mounted; integration puts it in Admin > Organization > Security), Employees / Worker detail / Clients (Details, Remove, Restore, "Removed" badge, "Show removed" filter, hidden by default), Manager Entry picker hides removed workers, `useAuth` signs out a removed user and `ProtectedRoute` shows "Your account was removed. Contact En En Garments."
- Tests: `src/test/permissions.test.ts` reach table, `protected-route.test.tsx` removed message, `scripts/verify-user-management.cjs` (all PASS on Test, run twice). tsc clean. Lint: only two old `any` errors on lines I did not touch.
- Browser (Test, 800px and 375px): renamed a worker, removed one with a wrong code then the right code, removed row shows badge under "Show removed". The Test `app_settings` table appeared mid-session (foundation applied by someone else), so the real `request` email path ran once and emailed a security code to the owner address.

Follow-ups for integration (not my files):
- `OrdersAdminPage` client picker still lists removed clients; add `.is("deactivated_at", null)` there.
- `types.ts`: I hand-added `profiles.deactivated_at/by`; regenerate from Test.
- Direct profile email/phone edits by RLS (client ProfilePage, employees.update holders via REST) only change the display copy, never the login. Lock them if that matters.
- Live rollout: migration `20261130020000`, deploy `admin-manage-user` + `owner-passcode`; RESEND key already used by existing functions.

## 2026-11-30 16:30 security review fixes
- Takeover guard: only an admin may change the login email/phone of staff or managers (an `employees.update` holder could otherwise reset a higher-privileged account's password). Name edits stay allowed. Deviates from the plain reading of "staff may edit workers/staff/managers": tell the owner.
- Edge functions refuse a removed caller. Known ceiling: a removed user's existing access token still passes table RLS until it expires (about 1 hour); refresh is blocked and the UI signs them out at once. Closing it fully means making `has_role`/`has_permission` return false for removed users (touches every policy), left as a follow-up.
