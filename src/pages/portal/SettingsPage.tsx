import { useEffect, useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import AccountSecurityCard from "@/components/settings/AccountSecurityCard";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";

// /client-portal/settings: client settings (replaces the old Profile page).
// Plan: plans/04d-settings-client.md. Notifications and Language cards are
// skipped on purpose: clients get no emails today (user_notifications go to
// staff/admin only; the client inbox is in-app) and the portal is English-only.

const profileSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(100),
  company: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
});

interface Profile {
  full_name: string | null;
  company: string | null;
  phone: string | null;
}

function CompanyProfileCard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [profile, setProfile] = useState<Profile>({ full_name: "", company: "", phone: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("full_name, company, phone")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setProfile(data as Profile);
        setLoading(false);
      });
  }, [user]);

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const fd = new FormData(e.currentTarget);
    const parsed = profileSchema.safeParse({
      full_name: String(fd.get("full_name") ?? ""),
      company: String(fd.get("company") ?? "") || undefined,
      phone: String(fd.get("phone") ?? "") || undefined,
    });
    if (!parsed.success) {
      toast({ title: "Invalid input", description: parsed.error.issues[0].message, variant: "destructive" });
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: parsed.data.full_name,
        company: parsed.data.company ?? null,
        phone: parsed.data.phone ?? null,
      })
      .eq("id", user.id);
    setSaving(false);
    if (error) {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Profile updated", description: "Your changes have been saved." });
  };

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Company profile</CardTitle>
        <CardDescription>Your name, company and phone number.</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="w-6 h-6 animate-spin text-accent" /></div>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            <div>
              <Label htmlFor="email">Email address</Label>
              <Input id="email" value={user?.email ?? ""} disabled className="mt-1.5 bg-muted/50 cursor-not-allowed" />
              <p className="text-xs text-muted-foreground mt-1">To change your email, use Change email in Sign-in and security below.</p>
            </div>
            <div>
              <Label htmlFor="full_name">Full name <span className="text-destructive">*</span></Label>
              <Input id="full_name" name="full_name" defaultValue={profile.full_name ?? ""} required maxLength={100} autoComplete="name" className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="company">Company name</Label>
              <Input id="company" name="company" defaultValue={profile.company ?? ""} maxLength={200} autoComplete="organization" className="mt-1.5" />
            </div>
            <div>
              <Label htmlFor="phone">Phone number</Label>
              <Input id="phone" name="phone" type="tel" defaultValue={profile.phone ?? ""} maxLength={30} autoComplete="tel" className="mt-1.5" />
            </div>
            <Button type="submit" disabled={saving} className="w-full sm:w-auto">
              {saving ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving...</> : "Save changes"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function SignOutEverywhereCard() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const signOutAll = async () => {
    try { sessionStorage.removeItem("gf-request-alert-dismissed"); } catch { /* storage blocked */ }
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) {
      toast({ title: "Could not sign out", description: error.message, variant: "destructive" });
      return;
    }
    navigate("/");
  };

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-base">Sign out on all devices</CardTitle>
        <CardDescription>Ends every active session, including this one. Use it if you lost a device or shared your login.</CardDescription>
      </CardHeader>
      <CardContent>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="w-full sm:w-auto gap-2"><LogOut className="w-4 h-4" />Sign out everywhere</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Sign out on all devices?</AlertDialogTitle>
              <AlertDialogDescription>You will be signed out here and everywhere else, and must log in again.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={signOutAll}>Sign out everywhere</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}

export default function ClientSettingsPage() {
  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <h1 className="font-heading text-3xl font-bold text-foreground">Settings</h1>
        <p className="text-base text-muted-foreground mt-1">Manage your contact details and sign-in.</p>
      </div>
      <CompanyProfileCard />
      <AccountSecurityCard />
      <SignOutEverywhereCard />
    </div>
  );
}
