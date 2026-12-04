import { useAuth } from "@/hooks/useAuth";
import { ACTION_LABELS, SECTIONS } from "@/lib/permissions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

/** Read-only view of what this account may do. Grants are managed by an admin in Employees. */
export default function MyAccessCard() {
  const { isAdmin, permissions, loading } = useAuth();

  const rows = SECTIONS.map((s) => ({
    ...s,
    held: s.actions.filter((a) => permissions.includes(`${s.key}.${a}`)),
  })).filter((r) => r.held.length > 0);
  const groups = [...new Set(rows.map((r) => r.group))];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">My access</CardTitle>
        <CardDescription>What you can do in the admin portal. Need something changed? Ask an admin.</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : isAdmin ? (
          <p className="text-sm">Full access to everything.</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No extra permissions granted yet.</p>
        ) : (
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g}>
                <h3 className="mb-2 text-sm font-medium text-muted-foreground">{g}</h3>
                <ul className="space-y-2">
                  {rows.filter((r) => r.group === g).map((r) => (
                    <li key={r.key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <span className="text-sm">{r.label}</span>
                      <span className="flex flex-wrap gap-1">
                        {r.held.map((a) => (
                          <Badge key={a} variant="secondary">{ACTION_LABELS[a]}</Badge>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
