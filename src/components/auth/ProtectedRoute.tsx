import { Navigate, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth, type AppRole } from "@/hooks/useAuth";
import en from "@/i18n/translations/en.json";
import ur from "@/i18n/translations/ur.json";
import romanUr from "@/i18n/translations/roman-ur.json";

const REMOVED_MSG = ([["en", en], ["ur", ur], ["roman-ur", romanUr]] as const).map(
  ([lang, d]) => [lang, d.auth.accountRemoved, d.auth.backToSignIn] as const,
);

interface Props {
  children: React.ReactNode;
  // If provided, the user must hold one of these roles to enter the route.
  // Omit for any-authenticated-user routes (e.g. client portal).
  requireRoles?: AppRole[];
  // If true, a client-role user whose profiles.client_activated is still
  // false (hasn't redeemed their access code yet, plan.md §7) is redirected
  // to /activate-account instead of being let through.
  requireClientActivated?: boolean;
}

// Wrapper component that gates a route by login state and (optionally) by role.
export default function ProtectedRoute({ children, requireRoles, requireClientActivated }: Props) {
  const { user, roles, clientActivated, removed, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-accent" />
      </div>
    );
  }

  if (!user && removed) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
        {/* All three languages: workers see this too, and it renders outside any language choice. */}
        {REMOVED_MSG.map(([lang, msg, back]) => (
          <div key={lang} lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
            <p className="font-medium text-foreground">{msg}</p>
            <a href="/auth" className="text-sm underline text-muted-foreground">{back}</a>
          </div>
        ))}
      </div>
    );
  }

  if (!user) {
    // Send the user to the auth page and remember where they came from
    return <Navigate to="/auth" state={{ from: location.pathname }} replace />;
  }

  if (requireRoles && requireRoles.length > 0) {
    const allowed = requireRoles.some((r) => roles.includes(r));
    if (!allowed) {
      return <Navigate to="/" replace />;
    }
  }

  if (requireClientActivated && roles.includes("client") && !clientActivated) {
    return <Navigate to="/activate-account" replace />;
  }

  return <>{children}</>;
}
