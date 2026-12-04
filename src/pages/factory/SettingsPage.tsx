// /factory/settings — worker settings (3 languages, big touch targets, no typing).
// Phone, name, department and pay are admin-only: shown read-only here.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Languages, LogOut, Type, UserRound } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage, type Language } from "@/i18n/LanguageContext";
import { useTranslation } from "@/i18n/useTranslation";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { DEPARTMENT_LABELS, SUB_DEPARTMENT_LABELS, type Department, type SubDepartment } from "@/lib/departmentEntries";

const LANGS: { code: Language; label: string }[] = [
  { code: "en", label: "English" },
  { code: "ur", label: "اردو" },
  { code: "roman-ur", label: "Roman Urdu" },
];

interface Details {
  full_name: string | null;
  employee_id: string | null;
  department: string | null;
  sub_department: string | null;
  phone: string | null;
}

// Big option button: icon + text, high contrast, selected state also shown with a check.
function Choice({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`w-full min-h-[56px] rounded-xl border-2 px-4 text-lg font-bold flex items-center justify-between gap-2 transition-colors ${
        selected ? "bg-blue-600 border-blue-700 text-white" : "bg-white border-slate-300 text-slate-900 hover:bg-slate-50"
      }`}
    >
      <span>{children}</span>
      {selected && <Check className="w-6 h-6 shrink-0" />}
    </button>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof Languages; title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
      <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
        <Icon className="w-6 h-6 text-blue-600" />
        {title}
      </h2>
      {children}
    </section>
  );
}

export default function WorkerSettingsPage() {
  const { user, signOut } = useAuth();
  const { language, setLanguage, textSize, setTextSize } = useLanguage();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [details, setDetails] = useState<Details | null>(null);
  const [confirmOut, setConfirmOut] = useState(false);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("full_name, employee_id, department, sub_department, phone")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => setDetails(data as Details | null));
  }, [user]);

  const rows: [string, string | null | undefined][] = [
    [t("factory.settings.name"), details?.full_name],
    [t("factory.settings.employeeId"), details?.employee_id],
    [t("factory.settings.department"), details?.department && (DEPARTMENT_LABELS[details.department as Department] ?? details.department)],
    [t("factory.settings.subDepartment"), details?.sub_department && (SUB_DEPARTMENT_LABELS[details.sub_department as SubDepartment] ?? details.sub_department)],
    [t("factory.settings.phone"), details?.phone ?? user?.phone],
  ];

  return (
    <div className="max-w-md mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">{t("factory.settings.title")}</h1>

      <Card icon={Languages} title={t("factory.settings.language")}>
        <p className="text-slate-600">{t("factory.settings.languageHint")}</p>
        {LANGS.map((l) => (
          <Choice
            key={l.code}
            selected={language === l.code}
            onClick={() => {
              setLanguage(l.code);
              toast.success(t("factory.settings.saved"));
            }}
          >
            {l.label}
          </Choice>
        ))}
      </Card>

      <Card icon={Type} title={t("factory.settings.textSize")}>
        <Choice selected={textSize === "normal"} onClick={() => setTextSize("normal")}>
          {t("factory.settings.normal")}
        </Choice>
        <Choice selected={textSize === "large"} onClick={() => setTextSize("large")}>
          <span className="text-2xl">{t("factory.settings.large")}</span>
        </Choice>
      </Card>

      <Card icon={UserRound} title={t("factory.settings.myDetails")}>
        <dl className="divide-y divide-slate-100">
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 py-2">
                <dt className="text-slate-500">{k}</dt>
                <dd className="font-bold text-slate-900 text-end break-all" dir="ltr">{v}</dd>
              </div>
            ))}
        </dl>
        <p className="text-slate-600 bg-slate-50 rounded-lg p-3">{t("factory.settings.askAdmin")}</p>
      </Card>

      <Card icon={LogOut} title={t("factory.settings.signOut")}>
        {confirmOut ? (
          <div className="space-y-2">
            <p className="text-lg font-bold text-slate-900">{t("factory.settings.signOutConfirm")}</p>
            <Button
              className="w-full min-h-[56px] text-lg font-bold bg-red-600 hover:bg-red-700 text-white"
              onClick={async () => {
                await signOut();
                navigate("/auth");
              }}
            >
              {t("factory.settings.yesSignOut")}
            </Button>
            <Button variant="outline" className="w-full min-h-[56px] text-lg font-bold" onClick={() => setConfirmOut(false)}>
              {t("factory.common.cancel")}
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            className="w-full min-h-[56px] text-lg font-bold border-2 border-red-300 text-red-700 hover:bg-red-50"
            onClick={() => setConfirmOut(true)}
          >
            <LogOut className="w-5 h-5 me-2" />
            {t("factory.settings.signOut")}
          </Button>
        )}
      </Card>
    </div>
  );
}
