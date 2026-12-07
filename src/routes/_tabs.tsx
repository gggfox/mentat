import {
  createFileRoute,
  Outlet,
  Link,
  useMatches,
  type LinkProps,
} from "@tanstack/react-router";
import {
  BookOpen,
  List,
  CalendarCheck,
  Layers,
  Scale,
  User,
  type LucideIcon,
} from "lucide-react";
import { AuthGuard } from "@/components/AuthGuard";
import { Role, useRole } from "@/hooks/useRole";

export const Route = createFileRoute("/_tabs")({
  component: TabsLayout,
});

type Tab = {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  icon: LucideIcon;
  /** Only an admin sees this tab. */
  adminOnly?: boolean;
};

const TABS: readonly Tab[] = [
  { to: "/", label: "Trips", icon: List },
  { to: "/habits", label: "Habits", icon: CalendarCheck },
  { to: "/review", label: "Review", icon: Layers },
  { to: "/weight", label: "Weight", icon: Scale },
  { to: "/library", label: "Library", icon: BookOpen, adminOnly: true },
  { to: "/profile", label: "Profile", icon: User },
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
        <nav className="tab-bar" aria-label="Main">
          {visibleTabs.map((tab) => {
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
                aria-label={tab.label}
                title={tab.label}
              >
                <Icon size={22} aria-hidden />
              </Link>
            );
          })}
        </nav>
      </div>
    </AuthGuard>
  );
}
