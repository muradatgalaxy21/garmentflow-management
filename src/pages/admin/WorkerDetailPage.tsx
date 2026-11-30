import { mergeDepartmentSkills } from "@/lib/workerSkills";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Briefcase, HardHat, Loader2, Pencil, Shield, User as UserIcon, UserCheck, UserX, Wrench } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/ConfirmDialog";
import { fmtDate } from "@/lib/format";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { DEPARTMENT_LABELS, deleteDepartmentEntryAndRestock, entryPieces, type Department, type EntryStage } from "@/lib/departmentEntries";
import DepartmentEntryDetailDialog, { type DepartmentEntryDetail } from "@/components/factory/DepartmentEntryDetailDialog";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { canEditContact, canRemoveUser } from "@/lib/userReach";
import { restoreUser } from "@/lib/userManagement";
import EditContactDialog from "@/components/users/EditContactDialog";
import RemoveUserDialog from "@/components/users/RemoveUserDialog";

type AppRole = "admin" | "staff" | "client" | "worker" | "manager";

interface Profile {
  id: string;
  full_name: string | null;
  company: string | null;
  phone: string | null;
  email: string | null;
  wage_type: "piece_rate" | "monthly_salary" | null;
  base_salary: number | null;
  default_piece_rate: number | null;
  skills: string[] | null;
  employee_id: string | null;
  deactivated_at: string | null;
  department: "accessories" | "cutting" | "sticker" | "printing" | "embroidery" | "quality" | "stitching" | "button_ops" | "clipping" | "press" | "quality_final" | "packing" | null;
}

const DEPARTMENTS = ["accessories", "cutting", "sticker", "printing", "embroidery", "quality", "lot_bundling", "stitching", "button_ops", "clipping", "press", "quality_final", "packing"] as const;

interface WorkEntry {
  id: string;
  batch_id: string;
  style_number: string;
  department: Department;
  stage: EntryStage;
  payload: Record<string, unknown>;
  total_cost: number | null;
  inventory_item_id: string | null;
  created_at: string;
}

export default function WorkerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isAdmin, user, can } = useAuth();
  const { toast } = useToast();
  const confirm = useConfirm();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [entries, setEntries] = useState<WorkEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [detailEntry, setDetailEntry] = useState<DepartmentEntryDetail | null>(null);

  useDocumentTitle(
    profile?.full_name
      ? `${profile.full_name} - Employees - Admin Portal - En En Garments`
      : "Worker Profile - Admin Portal - En En Garments"
  );

  const load = async () => {
    if (!id) return;
    setLoading(true);
    const [pRes, payRes, rRes, eRes] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
      // RLS: own row or payroll.view only.
      supabase.from("employee_pay").select("wage_type, base_salary, default_piece_rate").eq("user_id", id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", id),
      supabase
        .from("department_entries")
        .select("id, batch_id, department, stage, payload, total_cost, inventory_item_id, created_at")
        .eq("worker_id", id)
        .order("created_at", { ascending: false }),
    ]);
    if (!pRes.error) {
      const w = payRes.data;
      setProfile(pRes.data ? ({
        ...pRes.data,
        wage_type: (w?.wage_type ?? "piece_rate") as Profile["wage_type"],
        base_salary: w?.base_salary ?? 0,
        default_piece_rate: w?.default_piece_rate ?? 0,
      } as Profile) : null);
    }
    if (!rRes.error) setRoles((rRes.data ?? []).map((r) => r.role as AppRole));

    const tracking = eRes.data ?? [];
    if (tracking.length > 0) {
      const batchIds = [...new Set(tracking.map((t) => t.batch_id))];
      const { data: batches } = await supabase.from("production_batches").select("id, style_number").in("id", batchIds);
      const batchMap = new Map((batches ?? []).map((b) => [b.id, b.style_number]));
      setEntries(
        tracking.map((t) => ({
          id: t.id,
          batch_id: t.batch_id,
          style_number: batchMap.get(t.batch_id) ?? "—",
          department: t.department as Department,
          stage: t.stage as EntryStage,
          payload: (t.payload as Record<string, unknown>) ?? {},
          total_cost: t.total_cost,
          inventory_item_id: t.inventory_item_id,
          created_at: t.created_at,
        }))
      );
    } else {
      setEntries([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const hasAdmin = roles.includes("admin");
  const hasManager = roles.includes("manager");
  const hasWorker = roles.includes("worker");
  const isDihaari = profile?.wage_type !== "monthly_salary";

  // A department is "currently working on" once a start entry has no later end entry for the same batch+department.
  const currentEntries = entries.filter((e) => {
    if (e.stage !== "start") return false;
    return !entries.some((o) => o.stage === "end" && o.batch_id === e.batch_id && o.department === e.department && o.created_at > e.created_at);
  });
  const pastEntries = entries.filter((e) => !currentEntries.includes(e));

  const deleteEntry = async (entry: DepartmentEntryDetail) => {
    if (!(await confirm({ title: "Delete this work entry?", description: "This cannot be undone. If it used a tracked fabric/accessory item, that quantity is restocked.", confirmLabel: "Delete", destructive: true }))) return;
    const full = entries.find((e) => e.id === entry.id);
    try {
      await deleteDepartmentEntryAndRestock(
        {
          id: entry.id,
          inventory_item_id: full?.inventory_item_id,
          payload: full?.payload,
          batch_id: full?.batch_id,
          department: full?.department,
        },
        user!.id
      );
    } catch (err: any) {
      toast({ title: "Delete failed", description: err.message, variant: "destructive" });
      return;
    }
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
    setDetailEntry(null);
    toast({ title: "Entry deleted" });
  };

  const toggleRole = async (role: AppRole, hasIt: boolean) => {
    if (!id) return;
    if (hasIt && !(await confirm({ title: `Remove the ${role} role from this person?`, confirmLabel: "Remove", destructive: true }))) return;
    setBusy(role);
    const { error } = hasIt
      ? await supabase.from("user_roles").delete().eq("user_id", id).eq("role", role)
      : await supabase.from("user_roles").insert({ user_id: id, role });
    setBusy(null);
    if (error) {
      toast({ title: "Failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: hasIt ? `Removed ${role}` : `Granted ${role}` });
    load();
  };

  const restore = async () => {
    if (!id || !(await confirm({ title: `Restore ${profile?.full_name ?? "this person"}?`, description: "They can sign in again and show up in lists and pickers.", confirmLabel: "Restore" }))) return;
    try { await restoreUser(id); toast({ title: "Account restored" }); load(); }
    catch (err) { toast({ title: "Could not restore", description: (err as Error).message, variant: "destructive" }); }
  };

  const nextEmployeeId = () => {
    const match = profile?.employee_id?.match(/^EN-(\d+)$/i);
    return match ? profile!.employee_id! : "EN-001";
  };

  const saveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editing) return;
    setBusy("saving");
    const { error: payErr } = can("payroll.manage")
      ? await supabase.from("employee_pay").upsert({
          user_id: editing.id,
          wage_type: editing.wage_type ?? "piece_rate",
          base_salary: editing.base_salary ?? 0,
          default_piece_rate: editing.default_piece_rate ?? 0,
        })
      : { error: null };
    const { error } = payErr ? { error: payErr } : await supabase
      .from("profiles")
      .update({
        full_name: editing.full_name,
        skills: mergeDepartmentSkills(editing.skills, editing.department),
        department: editing.department,
      })
      .eq("id", editing.id);
    setBusy(null);
    if (error) {
      toast({ title: "Failed to update profile", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Worker profile updated successfully" });
    setEditing(null);
    load();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-accent" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => navigate("/admin/employees")}>
          <ArrowLeft className="w-4 h-4 mr-1" /> Back
        </Button>
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">Worker not found.</CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" onClick={() => navigate("/admin/employees")}>
        <ArrowLeft className="w-4 h-4 mr-1" /> Back to Employees
      </Button>

      <Card>
        <CardContent className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <UserIcon className="w-5 h-5 text-muted-foreground" />
              <h1 className="font-heading text-xl font-bold text-foreground">{profile.full_name ?? "Unnamed Worker"}</h1>
              {profile.employee_id && <Badge variant="secondary" className="font-mono text-xs">{profile.employee_id}</Badge>}
              {isDihaari ? (
                <StatusBadge tone="warning">Dihaari (Per-Piece)</StatusBadge>
              ) : (
                <StatusBadge tone="success">Permanent Monthly</StatusBadge>
              )}
              {profile.deactivated_at && <StatusBadge tone="danger">Removed</StatusBadge>}
              {hasAdmin && <StatusBadge tone="info">Admin</StatusBadge>}
              {hasManager && <StatusBadge tone="info">Manager</StatusBadge>}
              {hasWorker && <StatusBadge tone="neutral">Worker</StatusBadge>}
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground mt-2 flex-wrap">
              <span>{profile.email || profile.phone || "No direct contact"}</span>
              {can("payroll.view") && <span>• Wage: {isDihaari ? `Default ${profile.default_piece_rate || 0}/pc` : `Salary ${profile.base_salary || 0}/mo`}</span>}
              {profile.department && <span className="capitalize">• Dept: {profile.department}</span>}
              {profile.skills && profile.skills.length > 0 && (
                <span className="flex items-center gap-1"><Wrench className="w-3 h-3 text-accent" /> {profile.skills.join(", ")}</span>
              )}
            </div>
          </div>

          {(isAdmin || can("employees.update")) && (
            <div className="flex flex-wrap gap-2 items-center">
              {!profile.deactivated_at && canEditContact({ isAdmin, can, callerId: user?.id, targetId: profile.id, targetRoles: roles }) && (
                <Button size="sm" variant="outline" onClick={() => setContactOpen(true)}><Pencil className="w-3.5 h-3.5 mr-1" /> Edit details</Button>
              )}
              {canRemoveUser({ isAdmin, callerId: user?.id, targetId: profile.id, targetRoles: roles }) && (profile.deactivated_at
                ? <Button size="sm" variant="outline" onClick={restore}><UserCheck className="w-3.5 h-3.5 mr-1" /> Restore</Button>
                : <Button size="sm" variant="outline" className="text-destructive" onClick={() => setRemoveOpen(true)}><UserX className="w-3.5 h-3.5 mr-1" /> Remove account</Button>)}
              {!hasAdmin && !profile.deactivated_at && can("employees.update") && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEditing({ ...profile, employee_id: profile.employee_id || nextEmployeeId() })}
                >
                  <Briefcase className="w-3.5 h-3.5 mr-1" /> Edit Dihaari/Skills
                </Button>
              )}
              {isAdmin && (<>
              <Button
                size="sm"
                variant={hasManager ? "default" : "outline"}
                className={hasManager ? "bg-blue-600 hover:bg-blue-700 text-white" : ""}
                disabled={busy === "manager"}
                onClick={() => toggleRole("manager", hasManager)}
              >
                <Shield className="w-3.5 h-3.5 mr-1" />
                {hasManager ? "Manager" : "+ Grant Manager"}
              </Button>
              <Button
                size="sm"
                variant={hasWorker ? "secondary" : "outline"}
                disabled={busy === "worker"}
                onClick={() => toggleRole("worker", hasWorker)}
              >
                <HardHat className="w-3.5 h-3.5 mr-1" />
                {hasWorker ? "Worker Role" : "+ Worker Role"}
              </Button>
              </>)}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="py-4 border-b">
          <CardTitle className="text-base">Currently Working On ({currentEntries.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {currentEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No active batch work right now.</p>
          ) : (
            <WorkTable entries={currentEntries} onSelect={setDetailEntry} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="py-4 border-b">
          <CardTitle className="text-base">Work History ({pastEntries.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {pastEntries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No completed work logged yet.</p>
          ) : (
            <WorkTable entries={pastEntries} onSelect={setDetailEntry} />
          )}
        </CardContent>
      </Card>

      {contactOpen && <EditContactDialog person={profile} onClose={() => setContactOpen(false)} onSaved={load} />}
      {removeOpen && <RemoveUserDialog person={profile} onClose={() => setRemoveOpen(false)} onDone={load} />}

      <DepartmentEntryDetailDialog entry={detailEntry} onClose={() => setDetailEntry(null)} onDelete={can("employees.delete") ? deleteEntry : undefined} />

      {editing && (
        <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <HardHat className="w-5 h-5 text-accent" /> Worker Profile &amp; Dihaari Setup
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={saveProfile} className="space-y-4 py-2">
              <div>
                <Label className="text-xs font-semibold">Full Name</Label>
                <Input
                  value={editing.full_name || ""}
                  onChange={(e) => setEditing({ ...editing, full_name: e.target.value })}
                  className="mt-1"
                />
              </div>

              <div>
                <Label className="text-xs font-semibold">Employee ID / Worker Tag</Label>
                <Input value={editing.employee_id || ""} disabled className="mt-1 font-mono" />
                <p className="text-[11px] text-muted-foreground mt-1">Auto-assigned sequentially, not editable.</p>
              </div>

              {can("payroll.view") && (<>
              <div>
                <Label className="text-xs font-semibold">Employment &amp; Wage Type</Label>
                <Select
                  disabled={!can("payroll.manage")}
                  value={editing.wage_type || "piece_rate"}
                  onValueChange={(v: "piece_rate" | "monthly_salary") => setEditing({ ...editing, wage_type: v })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="piece_rate">Dihaari Worker (Paid Per Piece)</SelectItem>
                    <SelectItem value="monthly_salary">Permanent Employee (Fixed Monthly Salary)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {editing.wage_type === "monthly_salary" ? (
                <div>
                  <Label className="text-xs font-semibold">Monthly Base Salary (PKR / USD)</Label>
                  <Input
                    type="number"
                    disabled={!can("payroll.manage")}
                    value={editing.base_salary || 0}
                    onChange={(e) => setEditing({ ...editing, base_salary: Number(e.target.value) })}
                    className="mt-1"
                  />
                </div>
              ) : (
                <div>
                  <Label className="text-xs font-semibold">Default Piece Rate (PKR / Piece)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    disabled={!can("payroll.manage")}
                    value={editing.default_piece_rate || 0}
                    onChange={(e) => setEditing({ ...editing, default_piece_rate: Number(e.target.value) })}
                    className="mt-1"
                  />
                </div>
              )}
              </>)}

              <div>
                <Label className="text-xs font-semibold">Department (data-entry access)</Label>
                <Select
                  value={editing.department || "none"}
                  onValueChange={(v) => setEditing({ ...editing, department: v === "none" ? null : (v as Profile["department"]) })}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {DEPARTMENTS.map((d) => (
                      <SelectItem key={d} value={d} className="capitalize">{d.replace("_", " ")}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold mb-1.5 block">Assigned Line Roles &amp; Skills</Label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {["Cutting Master", "Stitching", "Singer", "Embroidery", "Printing", "QC", "Packing"].map((skill) => {
                    const currentSkills = editing.skills || [];
                    const isSelected = currentSkills.some((s) => s.toLowerCase() === skill.toLowerCase());
                    return (
                      <Badge
                        key={skill}
                        variant={isSelected ? "default" : "outline"}
                        className={`cursor-pointer px-2.5 py-1 text-xs transition-all ${
                          isSelected
                            ? "bg-accent text-accent-foreground font-bold border-accent"
                            : "bg-slate-900 text-slate-300 border-slate-700 hover:border-accent/50"
                        }`}
                        onClick={() => {
                          const updated = isSelected
                            ? currentSkills.filter((s) => s.toLowerCase() !== skill.toLowerCase())
                            : [...currentSkills, skill];
                          setEditing({ ...editing, skills: updated });
                        }}
                      >
                        {isSelected ? "✓ " : "+ "}{skill}
                      </Badge>
                    );
                  })}
                </div>
                <Input
                  value={(editing.skills || []).join(", ")}
                  placeholder="Additional skills e.g. Overlock, Buttoning..."
                  onChange={(e) => setEditing({
                    ...editing,
                    skills: e.target.value.split(",").map((s) => s.trim()).filter(Boolean)
                  })}
                  className="mt-1"
                />
              </div>

              <DialogFooter className="mt-4">
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                <Button type="submit" disabled={busy === "saving"}>Save Worker Settings</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function WorkTable({ entries, onSelect }: { entries: WorkEntry[]; onSelect: (entry: DepartmentEntryDetail) => void }) {
  return (
    <table className="w-full text-sm text-left">
      <thead className="bg-muted/50 text-xs uppercase text-muted-foreground font-semibold">
        <tr>
          <th className="p-3">Date</th>
          <th className="p-3">Batch</th>
          <th className="p-3">Department</th>
          <th className="p-3">Stage</th>
          <th className="p-3 text-right">Pieces</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {entries.map((e) => (
          <tr key={e.id} className="hover:bg-muted/20 cursor-pointer" onClick={() => onSelect(e)}>
            <td className="p-3 text-muted-foreground">{fmtDate(e.created_at)}</td>
            <td className="p-3 font-medium text-foreground">{e.style_number}</td>
            <td className="p-3">{DEPARTMENT_LABELS[e.department]}</td>
            <td className="p-3">
              <Badge variant="outline" className={e.stage === "end" ? "" : "bg-blue-50 text-blue-700 border-blue-200"}>
                {e.stage === "end" ? "Closed" : "In Progress"}
              </Badge>
            </td>
            <td className="p-3 text-right font-mono">
              {entryPieces(e) ?? "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
