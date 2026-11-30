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
