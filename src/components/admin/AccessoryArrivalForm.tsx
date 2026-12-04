import { useEffect, useMemo, useState } from "react";
import { Check, ChevronsUpDown, Loader2, PackagePlus, PlayCircle, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useToast } from "@/hooks/use-toast";
import { useConfirm } from "@/components/ConfirmDialog";
import { cn } from "@/lib/utils";
import { fmtDate } from "@/lib/format";
import { stageDays } from "@/lib/batchState";
import { ACCESSORY_GROUPS } from "@/lib/accessoryTypes";
import { UNITS, UNIT_LABELS } from "@/lib/units";
import {
  findExactMatches,
  setAccessoriesStage,
  submitAccessoryArrival,
  validateArrival,
  type ArrivalCategory,
  type ArrivalItem,
} from "@/lib/officeEntry";

interface Item extends ArrivalItem { quantity_on_hand: number }
interface StageRow { status: string; opened_at: string; closed_at: string | null }
interface WorkerOpt { id: string; full_name: string | null; employee_id: string | null }

const NONE = "none";

/**
 * Manager Entry > Accessories: start the stage, log each accessory/fabric as it arrives
 * (adds stock, tagged to the batch's order), and close it when everything is in.
 * Accessories gates nothing; it is tracked for timing only.
 */
export function AccessoryArrivalForm({ batchId, workDate, today, workers }: { batchId: string; workDate: string; today: string; workers: WorkerOpt[] }) {
  const { toast } = useToast();
  const confirm = useConfirm();
  const [stage, setStage] = useState<StageRow | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [category, setCategory] = useState<ArrivalCategory>("accessory");
  const [type, setType] = useState("");
  const [typeOpen, setTypeOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [itemId, setItemId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newUnit, setNewUnit] = useState("pcs");
  const [newCost, setNewCost] = useState("");
  const [quantity, setQuantity] = useState("");
  const [workerId, setWorkerId] = useState(NONE);
  const [notes, setNotes] = useState("");
  const [allReceived, setAllReceived] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadStage = () =>
    supabase.from("batch_department_status").select("status, opened_at, closed_at").eq("batch_id", batchId).eq("department", "accessories").maybeSingle()
      .then(({ data }) => setStage((data as StageRow) ?? null));
  const loadItems = () =>
    supabase.from("inventory_items").select("id, name, category, unit, attributes, quantity_on_hand").in("category", ["accessory", "fabric"]).order("name")
      .then(({ data }) => setItems((data as Item[]) ?? []));

  useEffect(() => { loadStage(); }, [batchId]);
  useEffect(() => { loadItems(); }, []);

  const resetItem = () => { setItemId(null); setCreating(false); setNewCost(""); };
  const pickCategory = (c: ArrivalCategory) => { setCategory(c); setType(""); setQuery(""); resetItem(); };

  // Items of this category (and type, for accessories) whose name contains what was typed.
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) =>
      i.category === category
      && (category !== "accessory" || !type || String(i.attributes?.type ?? "").toLowerCase() === type.toLowerCase())
      && (!q || i.name.toLowerCase().includes(q)));
  }, [items, category, type, query]);
  const exact = useMemo(() => (query.trim() ? findExactMatches(items, { category, type, name: query }) : []), [items, category, type, query]);
  const selected = items.find((i) => i.id === itemId) ?? null;
  const unit = selected?.unit ?? (creating ? newUnit : "");
  const qty = Number(quantity);

  const runStage = async (action: "start" | "close") => {
    if (action === "close" && !(await confirm({ title: "Close Accessories?", description: "Marks all accessories as received for this batch. Arrivals can still be logged after this." }))) return;
    setBusy(true);
    try {
      await setAccessoriesStage(batchId, action);
      toast({ title: action === "start" ? "Accessories started" : "Accessories closed" });
      await loadStage();
    } catch (err) {
      toast({ title: "Could not update Accessories", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const newItem = creating ? { name: query, category, type: category === "accessory" ? type : "", unit: newUnit, unit_cost: newCost === "" ? null : Number(newCost) } : null;
    const problem = validateArrival({ itemId, newItem, quantity: qty, workDate, today });
    if (problem) { toast({ title: problem, variant: "destructive" }); return; }
    const name = selected?.name ?? query.trim();
    const ok = await confirm({
      title: `Add ${qty} ${unit} of ${name}?`,
      description: `Adds stock to Inventory for this batch's order, arrival date ${workDate}${creating ? ". Creates a new inventory item" : ""}${allReceived ? ". Closes Accessories (all received)" : ""}.`,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await submitAccessoryArrival({ batchId, itemId, newItem, quantity: qty, workerId: workerId === NONE ? null : workerId, workDate, notes, allReceived });
      toast({ title: "Arrival saved", description: `${qty} ${unit} of ${name} added to Inventory.` });
      setQuery(""); resetItem(); setQuantity(""); setNotes(""); setAllReceived(false);
      await Promise.all([loadStage(), loadItems()]);
    } catch (err) {
      toast({ title: "Could not save the arrival", description: (err as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const days = stageDays(stage?.opened_at, stage?.closed_at);

  return (
    <div className="space-y-5">
      <div className="rounded-md border border-border bg-muted/40 p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        {!stage ? (
          <span className="text-muted-foreground">Accessories not started. Start it when the team begins finding accessories (the first arrival also starts it).</span>
        ) : stage.status === "closed" ? (
          <span>All accessories received · {fmtDate(stage.opened_at)} → {fmtDate(stage.closed_at)} · {days} day(s)</span>
        ) : (
          <span>Accessories in progress since {fmtDate(stage.opened_at)} · {days} day(s)</span>
        )}
        {!stage && <Button size="sm" variant="outline" disabled={busy} onClick={() => runStage("start")}><PlayCircle className="h-4 w-4 mr-1" /> Start accessories</Button>}
        {stage?.status === "open" && <Button size="sm" variant="outline" disabled={busy} onClick={() => runStage("close")}><CheckCircle2 className="h-4 w-4 mr-1" /> All received</Button>}
      </div>
      <p className="text-xs text-muted-foreground">Accessories does not lock Cutting or any later stage. Each arrival adds stock to Inventory, tagged to this batch's order.</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Category</Label>
          <div className="flex gap-2" role="radiogroup" aria-label="Category">
            {(["accessory", "fabric"] as const).map((c) => (
              <Button key={c} type="button" size="sm" role="radio" aria-checked={category === c} variant={category === c ? "default" : "outline"} onClick={() => pickCategory(c)}>
                {c === "accessory" ? "Accessory" : "Fabric"}
              </Button>
            ))}
          </div>
        </div>
        {category === "accessory" && (
          <div className="space-y-1.5 min-w-0">
            <Label>Type</Label>
            <Popover open={typeOpen} onOpenChange={setTypeOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" aria-expanded={typeOpen} aria-label="Accessory type" className="w-full justify-between font-normal">
                  <span className="truncate">{type || "Pick type (zip, eyelet…)"}</span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                <Command filter={(value, search) => (value.toLowerCase().includes(search.toLowerCase()) ? 1 : 0)}>
                  <CommandInput placeholder="Search type…" />
                  <CommandList>
                    <CommandEmpty>No such type.</CommandEmpty>
                    {ACCESSORY_GROUPS.map((g) => (
                      <CommandGroup key={g.category} heading={g.category}>
                        {g.items.map((t) => (
                          <CommandItem key={t} value={t} onSelect={() => { setType(t); setTypeOpen(false); resetItem(); }}>
                            <Check className={cn("mr-2 h-4 w-4", type === t ? "opacity-100" : "opacity-0")} /> {t}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    ))}
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="aa-name">{category === "fabric" ? "Fabric name (include colour)" : "Item name"}</Label>
        <Input id="aa-name" value={query} onChange={(e) => { setQuery(e.target.value); resetItem(); }} placeholder={category === "fabric" ? "e.g. Fleece 280gsm navy" : "e.g. YKK zip 7in black"} />
        <ul className="max-h-56 overflow-y-auto rounded-md border border-border divide-y divide-border" aria-label="Matching inventory items">
          {candidates.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">No matching items in Inventory.</li>}
          {candidates.map((i) => (
            <li key={i.id}>
              <button type="button" onClick={() => { setItemId(i.id); setCreating(false); }} aria-pressed={itemId === i.id}
                className={cn("w-full text-left px-3 py-2 text-sm flex items-center gap-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", itemId === i.id && "bg-muted")}>
                <Check className={cn("h-4 w-4 shrink-0", itemId === i.id ? "opacity-100" : "opacity-0")} />
                <span className="flex-1 truncate">{i.name}{exact.some((x) => x.id === i.id) && <span className="ml-2 text-xs text-success">exact match</span>}</span>
                <span className="text-xs text-muted-foreground whitespace-nowrap">{i.quantity_on_hand} {i.unit} in stock</span>
              </button>
            </li>
          ))}
        </ul>
        {query.trim() && exact.length === 0 && !creating && (
          <Button type="button" size="sm" variant="ghost" onClick={() => { setItemId(null); setCreating(true); }} disabled={category === "accessory" && !type}>
            <PackagePlus className="h-4 w-4 mr-1" /> Create new item "{query.trim()}"{category === "accessory" && !type ? " (pick the type first)" : ""}
          </Button>
        )}
      </div>

      {creating && (
        <div className="rounded-md border border-border p-3 grid gap-3 sm:grid-cols-2">
          <p className="sm:col-span-2 text-sm">New {category === "fabric" ? "fabric" : `${type} accessory`}: <span className="font-medium">{query.trim()}</span></p>
          <div className="space-y-1.5">
            <Label htmlFor="aa-unit">Unit</Label>
            <Select value={newUnit} onValueChange={setNewUnit}>
              <SelectTrigger id="aa-unit"><SelectValue /></SelectTrigger>
              <SelectContent>{UNITS.map((u) => <SelectItem key={u} value={u}>{UNIT_LABELS[u]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="aa-cost">Unit cost (Rs, optional)</Label>
            <Input id="aa-cost" type="number" inputMode="decimal" min={0} value={newCost} onChange={(e) => setNewCost(e.target.value)} />
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="aa-qty">Quantity arrived{unit ? ` (${unit})` : ""}</Label>
          <Input id="aa-qty" type="number" inputMode="decimal" min={0} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="aa-worker">Worker (optional)</Label>
          <Select value={workerId} onValueChange={setWorkerId}>
            <SelectTrigger id="aa-worker"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>None (entered by admin)</SelectItem>
              {workers.map((w) => <SelectItem key={w.id} value={w.id}>{w.full_name ?? "Unnamed"}{w.employee_id ? ` · ${w.employee_id}` : ""}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="aa-notes">Notes (optional)</Label>
        <Textarea id="aa-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Supplier, bill no." />
      </div>

      {stage?.status !== "closed" && (
        <label className="flex items-start gap-2 text-sm">
          <Checkbox className="mt-0.5" checked={allReceived} onCheckedChange={(v) => setAllReceived(v === true)} />
          <span>
            <span className="font-medium text-foreground">This was the last item: all accessories received</span>
            <span className="block text-muted-foreground">Closes Accessories for this batch (stops its timer).</span>
          </span>
        </label>
      )}

      <div className="flex justify-end border-t pt-4">
        <Button onClick={save} disabled={busy || (!itemId && !creating) || !(qty > 0)}>
          {busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />} Save arrival
        </Button>
      </div>
    </div>
  );
}
