import { createFileRoute, Outlet, Link, useMatches } from "@tanstack/react-router";
import { List, CalendarCheck, Scale, User } from "lucide-react";
import { AuthGuard } from "@/components/AuthGuard";

export const Route = createFileRoute("/_tabs")({
  component: TabsLayout,
});

const TABS = [
  { to: "/", label: "Trips", icon: List },
  { to: "/habits", label: "Habits", icon: CalendarCheck },
  { to: "/weight", label: "Weight", icon: Scale },
  { to: "/profile", label: "Profile", icon: User },
] as const;

function TabsLayout() {
  const matches = useMatches();
  const currentPath = matches[matches.length - 1]?.pathname ?? "/";

  return (
    <AuthGuard>
      <div className="screen tabs-layout">
        <div style={{ flex: 1, overflow: "auto" }}>
          <Outlet />
        </div>
        <nav className="tab-bar">
          {TABS.map((tab) => {
            const isActive =
              tab.to === "/"
                ? currentPath === "/"
                : currentPath.startsWith(tab.to);
            const Icon = tab.icon;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={isActive ? "active" : ""}
              >
                <Icon size={22} />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </AuthGuard>
  );
}
