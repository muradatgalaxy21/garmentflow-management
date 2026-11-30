import AccountSecurityCard from "@/components/settings/AccountSecurityCard";
import ProfileCard from "@/components/settings/personal/ProfileCard";
import SignOutAllCard from "@/components/settings/personal/SignOutAllCard";
import NotificationsCard from "@/components/settings/personal/NotificationsCard";
import MyAccessCard from "@/components/settings/personal/MyAccessCard";

// Personal settings for everyone in the admin portal (admin, staff, manager).
// Owned by the back-office settings worktree: plans/04b-settings-backoffice.md.
export default function PersonalSettings() {
  return (
    <div className="max-w-3xl space-y-6">
      <ProfileCard />
      <AccountSecurityCard />
      <SignOutAllCard />
      <NotificationsCard />
      <MyAccessCard />
    </div>
  );
}
