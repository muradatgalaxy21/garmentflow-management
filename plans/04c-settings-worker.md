# 04c — Worker settings (worktree C, branch `settings/worker`)

Master: [04-settings.md](04-settings.md). Read its rules first.

`/factory/settings` (`src/pages/factory/SettingsPage.tsx`). Worker UI rules apply: big high-contrast touch targets, icons + text, no typing, every string in `src/i18n/translations/{en,ur,roman-ur}.json`.

## Entry point
Add a settings (gear) button to the `FactoryLayout` header. Do not add a 6th bottom-nav item.

## Cards
1. **Language** — three big buttons (English / اردو / Roman Urdu). Saves `user_settings.language` and updates the app at once.
2. **Text size** — Normal / Large. Large bumps the base font size for `/factory` only (class on the factory layout root).
3. **My details (read-only)** — name, employee ID (EN-###), department (+ stitching sub-department), phone. Line: "To change these, ask the admin."
4. **Sign out** — big button with confirm.

## Language wiring (owns `src/i18n/LanguageContext.tsx`)
- Signed-in user with `user_settings.language` set → that language, on every device.
- Otherwise on `/factory` → `app_settings.default_worker_language` from `public_app_settings()` (fallback `roman-ur`).
- Keep the localStorage value as an offline/first-paint cache only. Admin routes stay English-only.
- Do not break signed-out pages (public site, auth) — they keep today's behaviour.

## Not here (security)
- Phone, name, department, rates, pay — admin only.
- No password: workers sign in by phone OTP.

## Verification
- Language choice follows the worker to a second browser.
- Org default language applies to a worker with no choice.
- 375px, Urdu RTL layout correct.

## Status log

## 2026-11-30 15:30
- Built: gear link in `FactoryLayout` header (no 6th nav item); `/factory/settings` with Language / Text size / My details (read-only) / Sign out (two-step confirm); strings in `factory.settings.*` for en/ur/roman-ur.
- `LanguageContext`: tracks the signed-in user, loads `user_settings.language` + `text_size` and `public_app_settings().default_worker_language`. Order: saved choice > localStorage cache > org default (only on `/factory`) > `roman-ur`. `setLanguage` / `setTextSize` upsert to `user_settings` (best-effort, cache set first). Cache cleared on sign-out so a shared phone does not leak the last worker's choice. Admin routes stay English; signed-out pages unchanged.
- Text size "Large": sets `<html>` font-size to 125% while the factory layout is mounted (rem-based sizes scale; a class on the layout root would not scale Tailwind rem sizes). Restored on leave.
- Checks: `tsc --noEmit` clean, lint 0 errors on touched files, `npm test` 107/107.
- **Blocker:** Test DB (`sngupbpnojvvgvqarcgc`) has no `user_settings` table and no `public_app_settings()` yet (foundation migration not applied; not applied here by rule). Until it is, the UI falls back to localStorage only; cross-device follow and org default are unverified.
- **Blocker:** seeded worker `test-worker-mshcuuyy-1@example.test` gets "Invalid login credentials" on Test, so no browser check as a worker yet (375px / Urdu RTL pending).
