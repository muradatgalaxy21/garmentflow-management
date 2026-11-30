import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { DEFAULT_USER_SETTINGS, fetchMySettings, saveMySettings, type UserSettings } from "@/lib/settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

/** Email on/off + per-kind mute. The in-app bell is unaffected; permission_change is always emailed. */
export default function NotificationsCard() {
  const { user, can } = useAuth();
  const { toast } = useToast();
  const [s, setS] = useState<UserSettings | null>(null);

  useEffect(() => {
    if (!user) return;
    fetchMySettings(user.id).then(setS).catch(() => setS(DEFAULT_USER_SETTINGS));
  }, [user]);

  // Only the kinds this person can actually receive.
  const kinds = [
    ...(can("rfqs.view") ? [{ kind: "new_rfq", label: "New RFQ" }] : []),
    ...(can("orders.view") ? [{ kind: "new_order", label: "New order" }] : []),
  ];

  const save = async (patch: Partial<UserSettings>) => {
    if (!user || !s) return;
    const prev = s;
    setS({ ...s, ...patch });
    try {
      await saveMySettings(user.id, patch);
    } catch (e) {
      setS(prev);
      toast({ title: "Not saved", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const toggleKind = (kind: string, on: boolean) =>
    save({ muted_kinds: on ? s!.muted_kinds.filter((k) => k !== kind) : [...s!.muted_kinds, kind] });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Notifications</CardTitle>
        <CardDescription>Choose which alerts reach your inbox. The bell in the app always shows everything.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!s ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <Row id="email_on" label="Email notifications" hint="Master switch for the emails below.">
              <Switch id="email_on" checked={s.email_notifications} onCheckedChange={(v) => save({ email_notifications: v })} />
            </Row>
            <div className="space-y-4 border-t pt-4">
              {kinds.map((k) => (
                <Row key={k.kind} id={`k_${k.kind}`} label={k.label}>
                  <Switch
                    id={`k_${k.kind}`}
                    disabled={!s.email_notifications}
                    checked={!s.muted_kinds.includes(k.kind)}
                    onCheckedChange={(v) => toggleKind(k.kind, v)}
                  />
                </Row>
              ))}
              <Row id="k_perm" label="Permission changes" hint="Always sent. Security alerts cannot be turned off.">
                <Switch id="k_perm" checked disabled />
              </Row>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function Row({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
