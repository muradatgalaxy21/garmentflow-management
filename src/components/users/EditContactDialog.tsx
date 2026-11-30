import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { updateUserDetails } from "@/lib/userManagement";

export interface ContactPerson { id: string; full_name: string | null; email: string | null; phone: string | null }

// Name / email / phone for someone else. The edge function re-checks who may do this.
export default function EditContactDialog({ person, onClose, onSaved }: { person: ContactPerson; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const { isAdmin } = useAuth();
  // Login email/phone are admin only (takeover guard in admin-manage-user). A phone with no
  // email is the login (workers); an email account's phone is contact info anyone may edit.
  const lockEmail = !isAdmin;
  const lockPhone = !isAdmin && !person.email;
  const [name, setName] = useState(person.full_name ?? "");
  const [email, setEmail] = useState(person.email ?? "");
  const [phone, setPhone] = useState(person.phone ?? "");
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await updateUserDetails(person.id, { fullName: name, email, phone });
      toast({ title: "Details updated" });
      onSaved();
      onClose();
    } catch (err) {
      toast({ title: "Could not save", description: (err as Error).message, variant: "destructive" });
    }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit details</DialogTitle>
          <DialogDescription>{isAdmin ? "Changing the email or phone changes how they sign in. Tell them about the change." : "You can change the name. Only an admin can change how someone signs in."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div>
            <Label htmlFor="ec-name" className="text-xs">Full name</Label>
            <Input id="ec-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="ec-email" className="text-xs">Email</Label>
            <Input id="ec-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={lockEmail} placeholder="Not set" className="mt-1" />
          </div>
          <div>
            <Label htmlFor="ec-phone" className="text-xs">Mobile number</Label>
            <Input id="ec-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} disabled={lockPhone} placeholder="03001234567" className="mt-1" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
