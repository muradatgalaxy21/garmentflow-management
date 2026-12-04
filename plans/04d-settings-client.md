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

## 2026-11-30 15:40
- Built `/client-portal/settings`: Company profile (moved from ProfilePage, same zod rules, email read-only), Sign-in & security (`AccountSecurityCard`), Sign out on all devices (`signOut({ scope: "global" })` behind a confirm dialog).
- `ProfilePage` now only redirects to Settings (App.tsx still routes `/client-portal/profile` to it). `PortalLayout`: nav item and avatar link point to Settings; brand text hidden below `sm` so it no longer overlaps the language switcher at 375px.
- Skipped **Notifications**: clients get no emails today. `user_notifications` (the email leg) is only written for staff/admin (new RFQ, new order, permission change); the client inbox is in-app only.
- Skipped **Language**: portal pages have no translations (English only).
- Blocker noted: `user_settings` is not on Test yet (foundation migration unapplied). Not needed by this page; nothing here reads it.
- Left for integration: `Header.tsx` (public site) and `TitleManager.tsx` still link/title `/client-portal/profile`; the redirect covers the link, `TitleManager` needs `/client-portal/settings` added. Both are outside this worktree's files.
- Verified on Test as a throwaway client: old profile URL lands on Settings, profile save persists across reload, no horizontal overflow at 375px. Cross-client RLS write check not run (profiles RLS untouched). tsc/eslint clean for touched files (repo has unrelated pre-existing tsc/lint errors in AdminAuthPage, DirectOrderPage etc.); `npm test` 107 passed.
