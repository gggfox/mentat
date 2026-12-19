import { createFileRoute, Outlet, useMatches } from "@tanstack/react-router";
import { AuthGuard } from "@/components/AuthGuard";
import { TabNav, type TabItem } from "@/components/shell/TabNav";
import { Role, useRole } from "@/hooks/useRole";

export const Route = createFileRoute("/_tabs")({
  component: TabsLayout,
});

type Tab = TabItem & {
  adminOnly?: boolean;
};

const TABS: readonly Tab[] = [
  { to: "/", label: "Trips", icon: "trips" },
  { to: "/habits", label: "Habits", icon: "habits" },
  { to: "/review", label: "Review", icon: "review" },
  { to: "/weight", label: "Weight", icon: "weight" },
  { to: "/library", label: "Library", icon: "library", adminOnly: true },
  { to: "/profile", label: "Profile", icon: "profile" },
];

function TabsLayout() {
  const matches = useMatches();
  const currentPath = matches[matches.length - 1]?.pathname ?? "/";
  const isAdmin = useRole() === Role.Admin;
  const visibleTabs = TABS.filter((tab) => !tab.adminOnly || isAdmin);

  return (
    <AuthGuard>
      <div className="screen tabs-layout">
        <div className="tabs-content">
          <Outlet />
        </div>
        <TabNav tabs={visibleTabs} currentPath={currentPath} />
      </div>
    </AuthGuard>
  );
}
