import { useAuth } from "@/hooks/useAuth";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { PageHeader } from "@/components/admin/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import PersonalSettings from "@/components/settings/PersonalSettings";
import AdminOrgSettings from "@/components/settings/admin/AdminOrgSettings";

// /admin/settings: "My account" for everyone in the admin portal; the
// Organization tab is admin-only here AND in RLS (app_settings).
export default function SettingsPage() {
  const { isAdmin } = useAuth();
  useDocumentTitle("Settings");
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Your account, and (admin) how the whole system behaves." />
      <Tabs defaultValue="me">
        <TabsList>
          <TabsTrigger value="me">My account</TabsTrigger>
          {isAdmin && <TabsTrigger value="org">Organization</TabsTrigger>}
        </TabsList>
        <TabsContent value="me" className="mt-6"><PersonalSettings /></TabsContent>
        {isAdmin && <TabsContent value="org" className="mt-6"><AdminOrgSettings /></TabsContent>}
      </Tabs>
    </div>
  );
}
