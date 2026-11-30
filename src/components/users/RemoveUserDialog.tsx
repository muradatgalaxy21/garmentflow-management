import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { deactivateUser, requestOwnerCode } from "@/lib/userManagement";

// Remove = deactivate: login blocked, history kept. Needs the code emailed to the owner.
export default function RemoveUserDialog({ person, onClose, onDone }: { person: { id: string; full_name: string | null }; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const [step, setStep] = useState<"confirm" | "code">("confirm");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const name = person.full_name ?? "this person";

  const sendCode = async () => {
    setBusy(true);
    try {
      const r = await requestOwnerCode("deactivate_user", person.id);
      toast(r.sent
        ? { title: "Code sent to the owner email" }
        : { title: "Code created but the email could not be sent", description: "The email service is not set up.", variant: "destructive" });
      setStep("code");
    } catch (err) {
      toast({ title: "Could not send code", description: (err as Error).message, variant: "destructive" });
    }
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deactivateUser(person.id, code);
      toast({ title: `${name} was removed`, description: "Login blocked. History kept. You can restore them later." });
      onDone();
      onClose();
    } catch (err) {
      toast({ title: "Could not remove", description: (err as Error).message, variant: "destructive" });
    }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Remove {name}?</DialogTitle>
          <DialogDescription>
            Their login is blocked and they are hidden from lists and pickers. Past work, payroll and reports keep their name. You can restore them later.
          </DialogDescription>
        </DialogHeader>
        {step === "code" && (
          <div>
            <Label htmlFor="rm-code" className="text-xs">6-digit code sent to the owner email</Label>
            <Input id="rm-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="mt-1 font-mono tracking-widest" placeholder="000000" />
            <button type="button" className="mt-2 text-xs text-muted-foreground underline" disabled={busy} onClick={sendCode}>Send a new code</button>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {step === "confirm"
            ? <Button variant="destructive" disabled={busy} onClick={sendCode}>{busy ? "Sending…" : "Send code to owner"}</Button>
            : <Button variant="destructive" disabled={busy || code.length !== 6} onClick={remove}>{busy ? "Removing…" : "Remove account"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
