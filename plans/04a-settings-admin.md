# 04a — Admin org settings (worktree A, branch `settings/admin-org`)

Master: [04-settings.md](04-settings.md). Read its rules first.

Admin › Settings › **Organization** tab (`src/components/settings/admin/AdminOrgSettings.tsx`). Admin only: the tab is hidden for others, and `app_settings` RLS blocks non-admin reads/writes. Each section is its own card with its own Save button and a "Last changed by X on date" line from `updated_by/updated_at`.

## Sections

### 1. Company & branding
- Fields: company name (required), address, phone, email, NTN, logo.
- Logo: upload to a new public storage bucket `branding` (admin-only write policy, public read), store URL in `logo_url`. PNG/JPG/SVG, max 1 MB.
- Wire: printable Start/End QR batch cards and finance report headers show company name + logo; outgoing emails (`send-notification-email`, `issue-client-code`) use `company_name` in the From name / footer.

### 2. Notifications & email
- Toggles: new RFQ, new client order, department closed. Permission-change alerts shown as "Always on (security)" — not a toggle.
- Daily summary: on/off + recipient emails (validated, max 10) + "Send now" button.
- Wire:
  - `notify_new_rfq` / `notify_new_order` → the DB trigger functions that call `notify_users` skip when off (migration `20261130010000_*`).
  - `notify_department_closed` → `notify-department-closed` edge function returns early when off.
  - `daily-summary` edge function: when called with `{send:true}` and enabled, emails the summary to the recipients via Resend. Admin-only caller check stays.
  - Per-user preferences (from 04b): `send-notification-email` skips users whose `user_settings.email_notifications = false` or whose `muted_kinds` contains the kind — **except** `permission_change`, which always sends.

### 3. Security & access
- Client activation code expiry (days, 1–90) → `issue-client-code` uses `app_settings.client_code_expiry_days` when the request gives none.
- Owner email: show read-only here. Changing it is built by worktree E (`OwnerEmailCard`); leave a clearly marked slot where the card will mount at integration.
- Admin accounts list (read-only): name, email, last sign-in. No add/remove here (admin creation stays on the hidden `/system-access` flow).
- `admin-request-code`: send the signup code to `app_settings.owner_email` instead of the hard-coded constant (read with service role).
- Link to permission change history (existing `permission_change_log`) if a viewer exists; otherwise skip.

### 4. Factory defaults
- Default worker language (`en` / `ur` / `roman-ur`): stored here; worktree C reads it via `public_app_settings()`.
- Default low-stock level for new inventory items → `InventoryPage` create form pre-fills `reorder_level`.
- Staff Helper on/off → `AdminLayout` hides `StaffAssistant` when off, and `staff-assistant/index.ts` refuses with a clear message (do not edit `kb.ts`; integration does).
- Quick links to the existing Piece & department rates page and Employees › permissions.

## Tests / verification
- Non-admin (staff with every permission) cannot read or update `app_settings` (script in `scripts/verify-app-settings.cjs` against Test, like the other verify scripts) and cannot change `owner_email` even as admin from the browser.
- Each toggle demonstrably changes behaviour on Test.

## Status log
