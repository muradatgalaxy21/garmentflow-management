// Org-wide settings, admin only (public.app_settings, RLS admin-only).
// Plan: plans/04a-settings-admin.md. Each card saves only its own fields.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Loader2, Upload, Trash2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { fmtDate, fmtDateTime } from "@/lib/format";
import type { Tables } from "@/integrations/supabase/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Row = Tables<"app_settings">;
type Patch = Partial<Omit<Row, "id" | "updated_at" | "updated_by" | "owner_email">>;

const emailSchema = z.string().trim().email().max(255);
const LOGO_TYPES = ["image/png", "image/jpeg", "image/svg+xml"];
const LOGO_MAX = 1024 * 1024;

export default function AdminOrgSettings() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error } = useQuery({
    queryKey: ["app-settings"],
    queryFn: async () => {
      const { data: row, error } = await supabase.from("app_settings").select("*").eq("id", true).single();
      if (error) throw error;
      const { data: who } = row.updated_by
        ? await supabase.from("profiles").select("full_name, email").eq("id", row.updated_by).maybeSingle()
        : { data: null };
      return { row: row as Row, updatedBy: who?.full_name || who?.email || null };
    },
  });

  const save = async (patch: Patch): Promise<boolean> => {
    const { error } = await supabase.from("app_settings").update(patch).eq("id", true);
    if (error) {
      toast({ title: "Not saved", description: error.message, variant: "destructive" });
      return false;
    }
    toast({ title: "Saved" });
    await qc.invalidateQueries({ queryKey: ["app-settings"] });
    await qc.invalidateQueries({ queryKey: ["public-app-settings"] }); // header logo / Staff Helper switch
    return true;
  };

  if (isLoading) return <Loader2 className="w-6 h-6 animate-spin text-accent mx-auto mt-12" />;
  if (error || !data) {
    return (
      <p className="text-sm text-destructive">
        Could not load organization settings{error instanceof Error ? `: ${error.message}` : ""}.
      </p>
    );
  }
  const { row, updatedBy } = data;
  const stamp = `Last changed${updatedBy ? ` by ${updatedBy}` : ""} on ${fmtDate(row.updated_at)}`;

  return (
    <div className="grid gap-6 max-w-3xl">
      <CompanyCard row={row} stamp={stamp} save={save} />
      <NotificationsCard row={row} stamp={stamp} save={save} />
      <SecurityCard row={row} stamp={stamp} save={save} />
      <FactoryCard row={row} stamp={stamp} save={save} />
    </div>
  );
}

interface SectionProps {
  row: Row;
  stamp: string;
  save: (patch: Patch) => Promise<boolean>;
}

function Section({ title, description, stamp, dirty, saving, onSave, children }: {
  title: string; description: string; stamp: string; dirty: boolean; saving: boolean; onSave: () => void; children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {children}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
          <span className="text-xs text-muted-foreground">{stamp}</span>
          <Button onClick={onSave} disabled={!dirty || saving}>
            {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="space-y-1">
      <Label className="text-sm">{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} />
    </div>
  );
}

/** Runs a save and tracks the busy flag. */
function useSaving(save: SectionProps["save"]) {
  const [saving, setSaving] = useState(false);
  return [saving, async (patch: Patch) => {
    setSaving(true);
    try { return await save(patch); } finally { setSaving(false); }
  }] as const;
}

// ---------------------------------------------------------------- 1. Company & branding
function CompanyCard({ row, stamp, save }: SectionProps) {
  const { toast } = useToast();
  const init = {
    company_name: row.company_name, company_address: row.company_address ?? "", company_phone: row.company_phone ?? "",
    company_email: row.company_email ?? "", company_ntn: row.company_ntn ?? "", logo_url: row.logo_url,
  };
  const [f, setF] = useState(init);
  const [uploading, setUploading] = useState(false);
  const [saving, run] = useSaving(save);
  useEffect(() => setF(init), [row.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof typeof init) => (e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) return toast({ title: "Use a PNG, JPG or SVG", variant: "destructive" });
    if (file.size > LOGO_MAX) return toast({ title: "Logo must be 1 MB or smaller", variant: "destructive" });
    setUploading(true);
    const ext = file.type === "image/svg+xml" ? "svg" : file.type === "image/png" ? "png" : "jpg";
    const path = `logo-${Date.now()}.${ext}`; // new name each time so caches never show the old logo
    const { error } = await supabase.storage.from("branding").upload(path, file, { contentType: file.type });
    setUploading(false);
    if (error) return toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    setF((p) => ({ ...p, logo_url: supabase.storage.from("branding").getPublicUrl(path).data.publicUrl }));
  };

  const submit = () => {
    const name = f.company_name.trim();
    if (!name) return toast({ title: "Company name is required", variant: "destructive" });
    if (f.company_email.trim() && !emailSchema.safeParse(f.company_email).success) {
      return toast({ title: "Company email is not valid", variant: "destructive" });
    }
    run({
      company_name: name.slice(0, 120),
      company_address: f.company_address.trim() || null,
      company_phone: f.company_phone.trim() || null,
      company_email: f.company_email.trim() || null,
      company_ntn: f.company_ntn.trim() || null,
      logo_url: f.logo_url,
    });
  };

  return (
    <Section title="Company & branding" stamp={stamp} saving={saving} onSave={submit} dirty={JSON.stringify(f) !== JSON.stringify(init)}
      description="Shown on printed batch QR labels, finance report printouts and the footer of outgoing emails.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company name *"><Input value={f.company_name} onChange={set("company_name")} maxLength={120} /></Field>
        <Field label="NTN"><Input value={f.company_ntn} onChange={set("company_ntn")} maxLength={40} /></Field>
        <Field label="Phone"><Input value={f.company_phone} onChange={set("company_phone")} maxLength={40} /></Field>
        <Field label="Email"><Input type="email" value={f.company_email} onChange={set("company_email")} maxLength={255} /></Field>
      </div>
      <Field label="Address"><Input value={f.company_address} onChange={set("company_address")} maxLength={300} /></Field>
      <Field label="Logo" hint="PNG, JPG or SVG, up to 1 MB.">
        <div className="flex flex-wrap items-center gap-3">
          {f.logo_url
            ? <img src={f.logo_url} alt="Company logo" className="h-12 max-w-[160px] object-contain rounded border bg-white p-1" />
            : <span className="text-sm text-muted-foreground">No logo</span>}
          <Button asChild variant="outline" size="sm" disabled={uploading}>
            <label className="cursor-pointer">
              {uploading ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Upload className="w-4 h-4 mr-1" />}
              {f.logo_url ? "Replace" : "Upload"}
              <input type="file" accept={LOGO_TYPES.join(",")} className="sr-only" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </Button>
          {f.logo_url && (
            <Button variant="ghost" size="sm" onClick={() => setF((p) => ({ ...p, logo_url: null }))}>
              <Trash2 className="w-4 h-4 mr-1" /> Remove
            </Button>
          )}
        </div>
      </Field>
    </Section>
  );
}

// ---------------------------------------------------------------- 2. Notifications & email
function parseRecipients(text: string): { list: string[]; bad: string | null } {
  const list = [...new Set(text.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
  return { list, bad: list.find((e) => !emailSchema.safeParse(e).success) ?? null };
}

function NotificationsCard({ row, stamp, save }: SectionProps) {
  const { toast } = useToast();
  const init = {
    notify_new_rfq: row.notify_new_rfq, notify_new_order: row.notify_new_order, notify_department_closed: row.notify_department_closed,
    daily_summary_enabled: row.daily_summary_enabled, recipients: row.daily_summary_recipients.join("\n"),
  };
  const [f, setF] = useState(init);
  const [sending, setSending] = useState(false);
  const [saving, run] = useSaving(save);
  useEffect(() => setF(init), [row.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(f) !== JSON.stringify(init);

  const submit = () => {
    const { list, bad } = parseRecipients(f.recipients);
    if (bad) return toast({ title: `"${bad}" is not a valid email`, variant: "destructive" });
    if (list.length > 10) return toast({ title: "At most 10 recipients", variant: "destructive" });
    run({
      notify_new_rfq: f.notify_new_rfq, notify_new_order: f.notify_new_order, notify_department_closed: f.notify_department_closed,
      daily_summary_enabled: f.daily_summary_enabled, daily_summary_recipients: list,
    });
  };

  const sendNow = async () => {
    setSending(true);
    const { data, error } = await supabase.functions.invoke("daily-summary", { body: { send: true } });
    setSending(false);
    if (error) {
      // functions.invoke hides the JSON body of non-2xx replies in `context`.
      const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
      return toast({ title: "Not sent", description: body?.error ?? error.message, variant: "destructive" });
    }
    toast({
      title: data?.emailSent ? "Summary emailed" : "Summary prepared",
      description: data?.emailSent ? `Sent to ${data.emailed} recipient(s).` : "Email delivery is not configured yet (no RESEND_API_KEY), so nothing left the server.",
    });
  };

  return (
    <Section title="Notifications & email" stamp={stamp} saving={saving} onSave={submit} dirty={dirty}
      description="Which events alert admins, managers and staff (bell and email).">
      <Toggle label="New RFQ" hint="Alert when a customer sends a quote request." checked={f.notify_new_rfq} onChange={(v) => setF((p) => ({ ...p, notify_new_rfq: v }))} />
      <Toggle label="New client order" hint="Alert when a client places an order from the portal." checked={f.notify_new_order} onChange={(v) => setF((p) => ({ ...p, notify_new_order: v }))} />
      <Toggle label="Department closed" hint="Email admins and managers when a batch finishes a department." checked={f.notify_department_closed} onChange={(v) => setF((p) => ({ ...p, notify_department_closed: v }))} />
      <Toggle label="Permission-change alerts" hint="Always on for security. Cannot be turned off." checked disabled onChange={() => {}} />
      <div className="space-y-3 pt-3 border-t">
        <Toggle label="Daily summary email" hint="Today's output, waste and department breakdown. Sent with the button below; not scheduled automatically yet."
          checked={f.daily_summary_enabled} onChange={(v) => setF((p) => ({ ...p, daily_summary_enabled: v }))} />
        <Field label="Recipients" hint="One per line or comma-separated. Up to 10.">
          <Textarea rows={3} value={f.recipients} onChange={(e) => setF((p) => ({ ...p, recipients: e.target.value }))} placeholder="owner@example.com" />
        </Field>
        <Button variant="outline" size="sm" onClick={sendNow} disabled={sending || dirty || !row.daily_summary_enabled || row.daily_summary_recipients.length === 0}>
          {sending ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Send className="w-4 h-4 mr-1" />}Send now
        </Button>
        {dirty && <p className="text-xs text-muted-foreground">Save your changes first; Send now uses the saved settings.</p>}
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- 3. Security & access
function SecurityCard({ row, stamp, save }: SectionProps) {
  const { toast } = useToast();
  const [days, setDays] = useState(String(row.client_code_expiry_days));
  const [saving, run] = useSaving(save);
  useEffect(() => setDays(String(row.client_code_expiry_days)), [row.updated_at, row.client_code_expiry_days]);
  const { data: admins } = useQuery({
    queryKey: ["admin-accounts"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_accounts");
      if (error) throw error;
      return data;
    },
  });

  const submit = () => {
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1 || n > 90) return toast({ title: "Enter 1 to 90 days", variant: "destructive" });
    run({ client_code_expiry_days: n });
  };

  return (
    <Section title="Security & access" stamp={stamp} saving={saving} onSave={submit} dirty={days !== String(row.client_code_expiry_days)}
      description="Sign-in codes, the owner address and who has admin access.">
      <Field label="Client activation code expiry (days)" hint="Used when a code is issued without its own expiry. Applies to new codes only.">
        <Input type="number" min={1} max={90} className="w-28" value={days} onChange={(e) => setDays(e.target.value)} />
      </Field>
      <div className="space-y-1">
        <Label className="text-sm">Owner email</Label>
        <p className="text-sm">{row.owner_email}</p>
        <p className="text-xs text-muted-foreground">Receives admin-signup codes. Read-only here; changing it needs a code sent to this address.</p>
        {/* SLOT: <OwnerEmailCard /> mounts here at integration (built in worktree E, plans/04e). */}
        <div data-slot="owner-email-card" />
      </div>
      <div className="space-y-2">
        <Label className="text-sm">Admin accounts</Label>
        {!admins ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : (
          <ul className="divide-y rounded border text-sm">
            {admins.map((a) => (
              <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-x-4 px-3 py-2">
                <span className="min-w-0 break-all"><span className="font-medium">{a.full_name || "Unnamed"}</span> <span className="text-muted-foreground">{a.email}</span></span>
                <span className="text-xs text-muted-foreground">{a.last_sign_in_at ? `Last sign-in ${fmtDateTime(a.last_sign_in_at)}` : "Never signed in"}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">
          Read-only. Permission changes are logged per person under <Link to="/admin/employees" className="underline">Employees › Permissions › Change history</Link>.
        </p>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------- 4. Factory defaults
const LANGS = [
  { v: "en", label: "English" },
  { v: "ur", label: "اردو (Urdu)" },
  { v: "roman-ur", label: "Roman Urdu" },
];

function FactoryCard({ row, stamp, save }: SectionProps) {
  const { toast } = useToast();
  const init = { lang: row.default_worker_language, low: String(row.low_stock_default), helper: row.staff_helper_enabled };
  const [f, setF] = useState(init);
  const [saving, run] = useSaving(save);
  useEffect(() => setF(init), [row.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => {
    const low = Number(f.low);
    if (!Number.isFinite(low) || low < 0) return toast({ title: "Low-stock level must be 0 or more", variant: "destructive" });
    run({ default_worker_language: f.lang, low_stock_default: low, staff_helper_enabled: f.helper });
  };

  return (
    <Section title="Factory defaults" stamp={stamp} saving={saving} onSave={submit} dirty={JSON.stringify(f) !== JSON.stringify(init)}
      description="Starting values for new people and items. Existing records keep what they have.">
      <Field label="Default worker language" hint="Workers who have not picked their own language see this one.">
        <Select value={f.lang} onValueChange={(v) => setF((p) => ({ ...p, lang: v }))}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent>{LANGS.map((l) => <SelectItem key={l.v} value={l.v}>{l.label}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Field label="Default low-stock level" hint="Pre-fills “Reorder level” when adding an inventory item.">
        <Input type="number" min={0} className="w-28" value={f.low} onChange={(e) => setF((p) => ({ ...p, low: e.target.value }))} />
      </Field>
      <Toggle label="Staff Helper" hint="The Help chat button for admin, staff and managers. When off, the button is hidden and the helper refuses to answer."
        checked={f.helper} onChange={(v) => setF((p) => ({ ...p, helper: v }))} />
      <p className="text-sm text-muted-foreground">
        Quick links: <Link to="/admin/batches" className="underline">Piece &amp; department rates</Link> (Batches › Department Rates) ·{" "}
        <Link to="/admin/employees" className="underline">Employees › Permissions</Link>
      </p>
    </Section>
  );
}
