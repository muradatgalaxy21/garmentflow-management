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
