import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_LABEL, MAX_SIZES, parseSizeLabels, planTotal, type SizeDraft } from "@/lib/sizes";

interface Props {
  rows: SizeDraft[];
  onChange: (rows: SizeDraft[]) => void;
  idPrefix?: string;
}

/** Label + qty rows, a "Paste sizes" field that fills the labels, and a live total. Controlled. */
export function SizePlanEditor({ rows, onChange, idPrefix = "sz" }: Props) {
  const [paste, setPaste] = useState("");

  const applyPaste = () => {
    const labels = parseSizeLabels(paste).slice(0, MAX_SIZES);
    if (labels.length === 0) return;
    // Labels fill the rows in order; quantities already typed on the same row position are kept.
    onChange(labels.map((size, i) => ({ size, qty: rows[i]?.qty ?? "" })));
    setPaste("");
  };
  const patch = (i: number, p: Partial<SizeDraft>) => onChange(rows.map((r, idx) => (idx === i ? { ...r, ...p } : r)));

  return (
    <div className="space-y-2">
      <div>
        <Label className="text-xs" htmlFor={`${idPrefix}-paste`}>Paste sizes (comma separated)</Label>
        <div className="mt-1 flex gap-2">
          <Input
            id={`${idPrefix}-paste`} className="min-w-0" placeholder="16, 18, S, M, L, XL"
            value={paste} onChange={(e) => setPaste(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyPaste(); } }}
          />
          <Button type="button" variant="outline" onClick={applyPaste} disabled={!paste.trim()}>Fill</Button>
        </div>
      </div>
      <div className="space-y-2">
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
            <Input
              aria-label={`Size ${i + 1} label`} placeholder="Size" maxLength={MAX_LABEL + 5}
              value={row.size} onChange={(e) => patch(i, { size: e.target.value })}
            />
            <Input
              aria-label={`Size ${i + 1} quantity`} type="number" inputMode="numeric" min="1" step="1" placeholder="Qty"
              value={row.qty} onChange={(e) => patch(i, { qty: e.target.value })}
            />
            <Button
              type="button" size="icon" variant="ghost" className="h-10 w-10" aria-label={`Remove size ${i + 1}`}
              disabled={rows.length === 1} onClick={() => onChange(rows.filter((_, idx) => idx !== i))}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <Button type="button" variant="outline" size="sm" disabled={rows.length >= MAX_SIZES} onClick={() => onChange([...rows, { size: "", qty: "" }])}>
          <Plus className="w-4 h-4 mr-1" /> Add size
        </Button>
        <span className="text-sm font-medium tabular-nums">Total {planTotal(rows).toLocaleString()}</span>
      </div>
    </div>
  );
}
