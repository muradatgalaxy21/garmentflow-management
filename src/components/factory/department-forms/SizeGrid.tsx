import { Minus, Plus } from "lucide-react";
import { useTranslation } from "@/i18n/useTranslation";
import { sumSizes, type SizeRow } from "@/lib/sizes";

interface SizeGridProps {
  title: string;
  plan: SizeRow[];
  values: Record<string, number>;
  onChange: (next: Record<string, number>) => void;
  /** What the form started from; rows that differ get a coloured edge. */
  initial: Record<string, number>;
  /** Upstream actuals shown in the footer; omit when there is none (cutting). */
  available?: Record<string, number>;
  /** Admin density (Manager Entry): smaller buttons and rows. */
  compact?: boolean;
}

/** Worker grid: one row per size, - / number / + (48px buttons, number is typeable). Logical spacing only, so Urdu RTL works. */
export default function SizeGrid({ title, plan, values, onChange, initial, available, compact }: SizeGridProps) {
  const { t } = useTranslation();
  const set = (label: string, n: number) => onChange({ ...values, [label]: Math.max(0, Math.floor(n) || 0) });
  const sz = compact ? "h-8" : "h-12";
  const btn = `${sz} ${compact ? "w-8" : "w-12"} shrink-0 rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-700 active:bg-slate-100`;
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-slate-700">{title}</p>
      <div className={`${compact ? "max-h-56" : "max-h-80"} overflow-y-auto rounded-lg border border-slate-300 bg-white divide-y divide-slate-200`}>
        {plan.map(({ size }) => {
          const changed = (values[size] ?? 0) !== (initial[size] ?? 0);
          return (
            <div
              key={size}
              className={`flex items-center justify-between gap-2 ${compact ? "px-2 py-1" : "px-3 py-1.5"} border-s-4 ${changed ? "border-amber-500 bg-amber-50" : "border-transparent"}`}
              title={changed ? t("factory.forms.sizes.differs") : undefined}
            >
              <span className={`${compact ? "text-sm" : "text-lg"} font-bold text-slate-900 min-w-12`} dir="ltr">{size}</span>
              <div className="flex items-center gap-1" dir="ltr">
                <button type="button" className={btn} aria-label="-" onClick={() => set(size, (values[size] ?? 0) - 1)}><Minus className="w-5 h-5" /></button>
                <input
                  type="number" inputMode="numeric" min={0}
                  value={values[size] ?? 0}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => set(size, parseInt(e.target.value))}
                  className={`${sz} ${compact ? "w-14 text-base" : "w-16 text-xl"} rounded-lg border border-slate-300 text-center font-bold text-slate-900`}
                />
                <button type="button" className={btn} aria-label="+" onClick={() => set(size, (values[size] ?? 0) + 1)}><Plus className="w-5 h-5" /></button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-sm font-bold text-slate-800 flex flex-wrap gap-x-3">
        <span>{t("factory.forms.sizes.total")} {sumSizes(values)}</span>
        <span className="text-slate-600">{t("factory.forms.sizes.plan")} {sumSizes(Object.fromEntries(plan.map((r) => [r.size, r.qty])))}</span>
        {available && <span className="text-slate-600">{t("factory.forms.sizes.available")} {sumSizes(available)}</span>}
      </p>
    </div>
  );
}
