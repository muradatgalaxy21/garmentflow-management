import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

// Same rules as the client profile page.
const schema = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(100),
  phone: z.string().trim().max(30).optional(),
});

interface Row {
  full_name: string | null;
  phone: string | null;
  employee_id: string | null;
  department: string | null;
}

/** Name + phone are editable. Role / employee ID / department are display-only; only name+phone are ever sent. */
export default function ProfileCard() {
  const { user, isAdmin, isManager, loading } = useAuth();
  const { toast } = useToast();
  const [row, setRow] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("full_name, phone, employee_id, department")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => setRow((data as Row | null) ?? { full_name: "", phone: "", employee_id: null, department: null }));
  }, [user]);

  const save = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const fd = new FormData(e.currentTarget);
    const parsed = schema.safeParse({
      full_name: String(fd.get("full_name") ?? ""),
      phone: String(fd.get("phone") ?? "") || undefined,
    });
    if (!parsed.success) {
      return toast({ title: "Invalid input", description: parsed.error.issues[0].message, variant: "destructive" });
    }
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: parsed.data.full_name, phone: parsed.data.phone ?? null })
      .eq("id", user.id);
    setSaving(false);
    if (error) return toast({ title: "Not saved", description: error.message, variant: "destructive" });
    toast({ title: "Profile updated" });
  };

  const role = isAdmin ? "Admin" : isManager ? "Manager" : "Staff";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Profile</CardTitle>
        <CardDescription>Your name and phone. Role, employee ID and department are set by an admin.</CardDescription>
      </CardHeader>
      <CardContent>
        {!row || loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="full_name">Full name</Label>
              <Input id="full_name" name="full_name" defaultValue={row.full_name ?? ""} maxLength={100} required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" name="phone" type="tel" defaultValue={row.phone ?? ""} maxLength={30} />
            </div>
            <ReadOnly label="Role" value={role} />
            <ReadOnly label="Employee ID" value={row.employee_id} />
            <ReadOnly label="Department" value={row.department} />
            <div className="md:col-span-2">
              <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save profile"}</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function ReadOnly({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input value={value || "—"} readOnly disabled />
    </div>
  );
}
