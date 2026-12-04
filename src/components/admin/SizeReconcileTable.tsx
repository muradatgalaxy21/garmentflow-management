import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { reconcileSizes, sizesShort, type ReconResult } from "@/lib/sizeReconcile";
import type { SizeRow } from "@/lib/sizes";
import { cn } from "@/lib/utils";

const n = (v: number) => v.toLocaleString();
// Dash for an empty cell while the stage is not finished: nothing to alarm about yet.
const cell = (v: number, closed: boolean) => (v === 0 && !closed ? "–" : n(v));

/** Plan / Cut / Reject / Packed / Difference per size (plans/05-size-tracking.md). Fetches the batch's END rows and stage status itself. */
export function SizeReconcileTable({ batchId, plan }: { batchId: string; plan: SizeRow[] }) {
  const [result, setResult] = useState<ReconResult | null>(null);
  const [failed, setFailed] = useState(false);
  const planKey = JSON.stringify(plan);

  useEffect(() => {
    let live = true;
    setResult(null); setFailed(false);
    Promise.all([
      supabase.from("department_entries").select("department, stage, payload")
        .eq("batch_id", batchId).eq("stage", "end").in("department", ["cutting", "quality_final", "packing"]),
      supabase.from("batch_department_status").select("department, status, skip_reason").eq("batch_id", batchId),
    ]).then(([e, s]) => {
      if (!live) return;
      if (e.error || s.error) { setFailed(true); return; }
      setResult(reconcileSizes(plan, (e.data ?? []) as never, s.data ?? []));
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchId, planKey]);

  if (failed) return <p className="text-sm text-muted-foreground">Could not load the size report.</p>;
  if (!result) return <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-accent" /></div>;

  const red = "text-destructive font-semibold";
  const amber = "text-warning font-semibold";
  const th = "px-3 py-1.5 text-right font-medium";
  const td = "px-3 py-1.5 text-right tabular-nums";
  const { cuttingClosed: cc, packingClosed: pc } = result;

  return (
    <div className="space-y-2">
      {sizesShort(result) && <StatusBadge tone="danger">Sizes short</StatusBadge>}
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm whitespace-nowrap">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className={cn(th, "text-left")}>Size</th>
              <th className={th}>Plan</th><th className={th}>Cut</th><th className={th}>Reject</th>
              <th className={th}>Packed</th><th className={th}>Difference</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {result.rows.map((r) => (
              <tr key={r.size}>
                <td className="px-3 py-1.5">{r.size}{r.extra && <span className="ml-1 text-xs text-warning">extra size</span>}</td>
                <td className={td}>{n(r.plan)}</td>
                <td className={cn(td, r.cutRed && red, r.cutAmber && amber)}>{cell(r.cut, cc)}</td>
                <td className={td}>{r.reject ? n(r.reject) : "–"}</td>
                <td className={td}>{cell(r.packed, pc)}</td>
                <td className={cn(td, r.diffRed && red, r.diffAmber && amber)}>{pc || r.packed ? n(r.difference) : "–"}</td>
              </tr>
            ))}
            {result.unsized && (
              <tr className="text-muted-foreground">
                <td className="px-3 py-1.5">Unsized</td>
                <td className={td}>–</td>
                <td className={td}>{result.unsized.cut ? n(result.unsized.cut) : "–"}</td>
                <td className={td}>{result.unsized.reject ? n(result.unsized.reject) : "–"}</td>
                <td className={td}>{result.unsized.packed ? n(result.unsized.packed) : "–"}</td>
                <td className={td}>–</td>
              </tr>
            )}
          </tbody>
          <tfoot className="border-t bg-muted/30 font-medium">
            <tr>
              <td className="px-3 py-1.5">Total</td>
              <td className={td}>{n(result.totals.plan)}</td>
              <td className={td}>{cell(result.totals.cut, cc)}</td>
              <td className={td}>{result.totals.reject ? n(result.totals.reject) : "–"}</td>
              <td className={td}>{cell(result.totals.packed, pc)}</td>
              <td className={td}>{pc || result.totals.packed ? n(result.totals.difference) : "–"}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {result.unsized && <p className="text-xs text-muted-foreground">Unsized = pieces logged without a size breakdown (office or older entries).</p>}
    </div>
  );
}
