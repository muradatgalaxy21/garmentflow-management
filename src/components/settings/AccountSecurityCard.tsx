import { useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const passwordSchema = z.string().min(8, "At least 8 characters").max(72);
const emailSchema = z.string().trim().email("Enter a valid email").max(255);

/**
 * Change password / change email for email+password accounts (clients, staff,
 * managers, admin). Workers sign in by phone OTP and never see this card.
 * Both changes ask for the current password first, so a borrowed open session
 * can't take over the account.
 */
export default function AccountSecurityCard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState<"password" | "email" | null>(null);

  if (!user?.email) return null;

  const verifyCurrent = async (current: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: user.email!, password: current });
    if (error) throw new Error("Current password is wrong");
  };

  const fail = (e: unknown) =>
    toast({ title: "Not saved", description: e instanceof Error ? e.message : String(e), variant: "destructive" });

  const changePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const next = String(fd.get("new_password") ?? "");
    if (next !== String(fd.get("confirm_password") ?? "")) return fail("New passwords do not match");
    const parsed = passwordSchema.safeParse(next);
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    setBusy("password");
    try {
      await verifyCurrent(String(fd.get("current_password") ?? ""));
      const { error } = await supabase.auth.updateUser({ password: parsed.data });
      if (error) throw error;
      form.reset();
      toast({ title: "Password changed" });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  const changeEmail = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const parsed = emailSchema.safeParse(fd.get("new_email"));
    if (!parsed.success) return fail(parsed.error.issues[0].message);
    if (parsed.data.toLowerCase() === user.email!.toLowerCase()) return fail("That is already your email");
    setBusy("email");
    try {
      await verifyCurrent(String(fd.get("email_current_password") ?? ""));
      const { error } = await supabase.auth.updateUser(
        { email: parsed.data },
        { emailRedirectTo: window.location.href },
      );
      if (error) throw error;
      form.reset();
      toast({ title: "Check both inboxes", description: `Click the confirm link sent to ${parsed.data}. If one also arrives at ${user.email}, click that too. The change applies only after that.` });
    } catch (err) {
      fail(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sign-in &amp; security</CardTitle>
        <CardDescription>Signed in as {user.email}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-8 md:grid-cols-2">
        <form onSubmit={changePassword} className="space-y-3">
          <h3 className="font-medium">Change password</h3>
          <div className="space-y-1">
            <Label htmlFor="current_password">Current password</Label>
            <Input id="current_password" name="current_password" type="password" autoComplete="current-password" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new_password">New password</Label>
            <Input id="new_password" name="new_password" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="confirm_password">Confirm new password</Label>
            <Input id="confirm_password" name="confirm_password" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          <Button type="submit" disabled={busy !== null}>{busy === "password" ? "Saving…" : "Change password"}</Button>
        </form>
        <form onSubmit={changeEmail} className="space-y-3">
          <h3 className="font-medium">Change email</h3>
          <div className="space-y-1">
            <Label htmlFor="new_email">New email</Label>
            <Input id="new_email" name="new_email" type="email" autoComplete="email" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="email_current_password">Current password</Label>
            <Input id="email_current_password" name="email_current_password" type="password" autoComplete="current-password" required />
          </div>
          <p className="text-sm text-muted-foreground">We email a confirmation link to the new address (and, for security, usually to your current one too). Your email changes only after every link is clicked.</p>
          <Button type="submit" variant="outline" disabled={busy !== null}>{busy === "email" ? "Sending…" : "Change email"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
