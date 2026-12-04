import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { confirmOwnerEmail, requestOwnerCode } from "@/lib/userManagement";

// The owner email receives the codes for removing accounts and admin signups.
// Changing it needs a code sent to the CURRENT owner email; the browser can never write it directly.
export default function OwnerEmailCard() {
  const { toast } = useToast();
  const [current, setCurrent] = useState<string | null>(null);
  const [step, setStep] = useState<"view" | "email" | "code">("view");
  const [next, setNext] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => supabase.from("app_settings").select("owner_email").eq("id", true).maybeSingle().then(({ data }) => setCurrent(data?.owner_email ?? null));
  useEffect(() => { load(); }, []);

  const send = async () => {
    setBusy(true);
    try {
      const r = await requestOwnerCode("change_owner_email", next.trim());
      toast(r.sent
        ? { title: "Code sent to the current owner email" }
        : { title: "Code created but the email could not be sent", description: "The email service is not set up.", variant: "destructive" });
      setStep("code");
    } catch (err) {
      toast({ title: "Could not send code", description: (err as Error).message, variant: "destructive" });
    }
    setBusy(false);
  };

  const save = async () => {
    setBusy(true);
    try {
      await confirmOwnerEmail(code, next.trim());
      toast({ title: "Owner email changed" });
      setStep("view"); setNext(""); setCode("");
      load();
    } catch (err) {
      toast({ title: "Could not change owner email", description: (err as Error).message, variant: "destructive" });
    }
    setBusy(false);
  };

  const cancel = () => { setStep("view"); setNext(""); setCode(""); };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Owner email</CardTitle>
        <CardDescription>Security codes (removing accounts, admin signup) go to this address.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm font-medium">{current ?? "Not set"}</p>
        {step === "view" && <Button variant="outline" size="sm" onClick={() => setStep("email")}>Change</Button>}
        {step !== "view" && (
          <div className="space-y-3">
            <div>
              <Label htmlFor="oe-new" className="text-xs">New owner email</Label>
              <Input id="oe-new" type="email" value={next} onChange={(e) => setNext(e.target.value)} disabled={step === "code"} className="mt-1" />
            </div>
            {step === "code" && (
              <div>
                <Label htmlFor="oe-code" className="text-xs">6-digit code sent to {current}</Label>
                <Input id="oe-code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="mt-1 font-mono tracking-widest" placeholder="000000" />
              </div>
            )}
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={cancel}>Cancel</Button>
              {step === "email"
                ? <Button size="sm" disabled={busy || !next.includes("@")} onClick={send}>{busy ? "Sending…" : "Send code to current owner"}</Button>
                : <Button size="sm" disabled={busy || code.length !== 6} onClick={save}>{busy ? "Saving…" : "Save new owner email"}</Button>}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
