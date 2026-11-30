# 04d — Client settings (worktree D, branch `settings/client`)

Master: [04-settings.md](04-settings.md). Read its rules first.

`/client-portal/settings` (`src/pages/portal/SettingsPage.tsx`). Replaces the separate Profile page: `/client-portal/profile` redirects to `/client-portal/settings`, and the "Profile" nav item / avatar link in `PortalLayout` point to Settings.

## Cards
1. **Company profile** — contact name, company, phone (move the existing `ProfilePage` form here; same zod rules). Email shown read-only with "change it below".
2. **Sign-in & security** — existing `AccountSecurityCard` (password + email change) plus "Sign out on all devices" (`signOut({ scope: "global" })`, confirm).
3. **Notifications** — only if the client really receives emails today (check `client_inbox_messages` / order update flows). If yes, an on/off using `user_settings.email_notifications`, and wire the sender to respect it; activation codes and security emails always send. If clients get no emails today, skip this card and say so.
4. **Language** — only if the client portal is translated. If it is English-only, skip.

## Not here (security)
- Activation status, invite codes, order prices/terms — admin side only.
- Account closing: clients ask the admin (admin deactivates via worktree E).

## Verification
- Old `/client-portal/profile` links land on Settings.
- Profile save works; another client's row cannot be changed (RLS).
- 375px.

## Status log
