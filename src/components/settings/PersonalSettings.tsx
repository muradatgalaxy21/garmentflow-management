import AccountSecurityCard from "@/components/settings/AccountSecurityCard";

// Personal settings for everyone in the admin portal (admin, staff, manager).
// Owned by the back-office settings worktree: plans/04b-settings-backoffice.md.
export default function PersonalSettings() {
  return (
    <div className="space-y-6">
      <AccountSecurityCard />
    </div>
  );
}
