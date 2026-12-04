import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "@/i18n/useTranslation";
import { supabase } from "@/integrations/supabase/client";
import { getStartRate, insertDepartmentEntry, submitEndForVerification, type Department } from "@/lib/departmentEntries";
import { asPlan, prefillFromPlan, sumSizes, type SizeRow } from "@/lib/sizes";
import SizeGrid from "./SizeGrid";
import type { DepartmentFormProps } from "./types";

interface EndConfirmationFormProps extends DepartmentFormProps {
  department: Department;
}

const SIZE_DEPTS: Department[] = ["cutting", "quality_final", "packing"];

export default function EndConfirmationForm({ department, batchId, workerId, styleNumber, onSubmitted }: EndConfirmationFormProps) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [quantityCompleted, setQuantityCompleted] = useState<number>(0);
  const [quantityWasted, setQuantityWasted] = useState<number>(0);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [plan, setPlan] = useState<SizeRow[] | null>(null);
  const [sizes, setSizes] = useState<Record<string, number>>({});
  const [initial, setInitial] = useState<Record<string, number>>({});
  const [available, setAvailable] = useState<Record<string, number> | undefined>();
  // Quality Final: completed follows (cut total - rejects) until the worker types their own number.
  const [cutBase, setCutBase] = useState(0);
  const [completedTouched, setCompletedTouched] = useState(false);

  const isQF = department === "quality_final";
  // Cutting and packing grid = pieces done; Quality Final grid = rejects.
  const sizeKey = isQF ? "sizes_wasted" : "sizes_completed";
  const sized = !!plan;
  const gridSum = sumSizes(sizes);
  const completed = sized && isQF ? (completedTouched ? quantityCompleted : Math.max(0, cutBase - gridSum)) : sized ? gridSum : quantityCompleted;
  const wasted = sized && isQF ? gridSum : quantityWasted;

  const loadSizes = async () => {
    if (!SIZE_DEPTS.includes(department)) return;
    const { data: b } = await supabase.from("production_batches").select("size_plan").eq("id", batchId).maybeSingle();
    const p = asPlan(b?.size_plan);
    if (!p) { setPlan(null); return; }
    const { data: rows, error } = await supabase.rpc("batch_size_actuals", { _batch_id: batchId });
    if (error) throw error;
    const act = new Map((rows ?? []).map((r) => [r.size, r]));
    const cut = (l: string) => Number(act.get(l)?.cut ?? 0);
    const planQty = prefillFromPlan(p);
    const cutTotal = p.reduce((s, r) => s + cut(r.size), 0);
    let start: Record<string, number> = {};
    let avail: Record<string, number> | undefined;
    if (department === "cutting") start = planQty;
    else if (isQF) {
      p.forEach((r) => (start[r.size] = 0));
      setCutBase(cutTotal > 0 ? cutTotal : sumSizes(planQty)); // plan fallback when nothing was cut by size
      setCompletedTouched(false);
      avail = cutTotal > 0 ? Object.fromEntries(p.map((r) => [r.size, cut(r.size)])) : planQty;
    } else {
      // packing: cut - rejected - already packed per size (floor 0); plan qty for a size with no cutting data
      avail = Object.fromEntries(p.map((r) => {
        const a = act.get(r.size);
        return [r.size, cut(r.size) > 0 ? Math.max(0, cut(r.size) - Number(a?.rejected ?? 0) - Number(a?.packed ?? 0)) : r.qty];
      }));
      start = { ...avail };
    }
    setPlan(p); setSizes(start); setInitial(start); setAvailable(avail);
  };
  useEffect(() => {
    loadSizes().catch((e) => { setPlan(null); toast({ title: e.message, variant: "destructive" }); });
  }, [department, batchId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async () => {
    if (completed <= 0 && wasted <= 0) {
      toast({ title: t(sized ? "factory.forms.sizes.enterPieces" : "factory.forms.endConfirmation.enterCompletedOrWasted"), variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      // Pay = rate (chosen at START) x completed; cost is stamped when admin accepts this END.
      const ratePerPiece = await getStartRate(batchId, department, workerId);
      const sizePart = sized ? { [sizeKey]: Object.fromEntries(plan!.map((r) => [r.size, sizes[r.size] ?? 0])) } : {};
      await insertDepartmentEntry({
        department,
        batchId,
        workerId,
        stage: "end",
        payload: {
          quantity_completed: completed,
          quantity_wasted: wasted,
          rate_per_piece: ratePerPiece,
          notes: notes || null,
          ...sizePart,
        },
      });
      await submitEndForVerification({
        batchId,
        department,
        workerId,
        styleNumber,
        quantityCompleted: completed,
        quantityWasted: wasted,
        notes,
        sizes: sizePart,
      });
      toast({ title: t("factory.forms.endConfirmation.batchEndSubmitted") });
      onSubmitted();
    } catch (err: any) {
      const planChanged = sized && /size|plan/i.test(err.message ?? "");
      toast({
        title: t(planChanged ? "factory.forms.sizes.planChanged" : "factory.forms.endConfirmation.errorConfirmingEnd"),
        description: err.message,
        variant: "destructive",
      });
      if (planChanged) loadSizes().catch(() => setPlan(null));
    } finally {
      setSubmitting(false);
    }
  };

  const bigNumber = "bg-white border-slate-300 text-slate-900 text-center text-xl font-bold h-11 rounded-lg mt-1";
  return (
    <Card className="bg-[#e9ecef]/60 border border-slate-300/70 rounded-xl shadow-xs">
      <CardContent className="p-4 space-y-4">
        {sized && (
          <SizeGrid
            title={t(isQF ? "factory.forms.sizes.rejectsTitle" : "factory.forms.sizes.title")}
            plan={plan!}
            values={sizes}
            onChange={setSizes}
            initial={initial}
            available={available}
          />
        )}
        <div>
          <Label className="text-xs font-bold text-slate-700">{t("factory.forms.endConfirmation.completedQuantity")}</Label>
          <Input
            type="number"
            min="0"
            value={completed}
            readOnly={sized && !isQF}
            onChange={(e) => { setCompletedTouched(true); setQuantityCompleted(Math.max(0, parseInt(e.target.value) || 0)); }}
            className={bigNumber}
          />
        </div>
        <div>
          <Label className="text-xs font-bold text-slate-700">{t("factory.forms.endConfirmation.wastedQuantity")}</Label>
          <Input
            type="number"
            min="0"
            value={wasted}
            readOnly={sized && isQF}
            onChange={(e) => setQuantityWasted(Math.max(0, parseInt(e.target.value) || 0))}
            className={bigNumber}
          />
        </div>
        <div>
          <Label className="text-xs font-medium text-slate-600">{t("factory.entry.notes")}</Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder={t("factory.forms.endConfirmation.notesPlaceholder")}
            className="mt-1 bg-white border-slate-300 text-slate-900 text-xs placeholder:text-slate-400 rounded-lg"
          />
        </div>
        <Button
          size="lg"
          className="w-full h-12 text-base font-bold bg-[#4675a8] hover:bg-[#38608b] text-white shadow-xs rounded-xl"
          onClick={handleSubmit}
          disabled={submitting}
        >
          {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : t("factory.forms.endConfirmation.confirmBatchEnd")}
        </Button>
      </CardContent>
    </Card>
  );
}
