// Org-wide settings (public.app_settings) for edge functions, read with the
// service role. If the table is missing or unreadable we fall back to the
// pre-settings behaviour, so a function can be deployed before the migration.
// deno-lint-ignore no-explicit-any
type Db = any;

export interface OrgSettings {
  company_name: string;
  notify_department_closed: boolean;
  daily_summary_enabled: boolean;
  daily_summary_recipients: string[];
  owner_email: string | null;
  client_code_expiry_days: number;
  staff_helper_enabled: boolean;
}

const DEFAULTS: OrgSettings = {
  company_name: "En En Garments",
  notify_department_closed: true,
  daily_summary_enabled: false,
  daily_summary_recipients: [],
  owner_email: null,
  client_code_expiry_days: 14,
  staff_helper_enabled: true,
};

export async function loadOrgSettings(admin: Db): Promise<OrgSettings> {
  const { data, error } = await admin.from("app_settings").select("*").eq("id", true).maybeSingle();
  if (error || !data) return DEFAULTS;
  return { ...DEFAULTS, ...data };
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Footer line for outgoing emails. */
export const emailFooter = (company: string) =>
  `<p style="color:#888;font-size:12px;margin-top:24px">${escapeHtml(company)}</p>`;
