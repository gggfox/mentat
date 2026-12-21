import { useState } from "react";
import { createFileRoute, Outlet, useLocation, useMatches, useNavigate } from "@tanstack/react-router";
import { AuthGuard } from "@/components/AuthGuard";
import { activeTabIndex, TabNav, type TabItem } from "@/components/shell/TabNav";
import type { SwipeDirection } from "@/components/shell/tabSwipe";
import { usePreloadTabs } from "@/components/shell/usePreloadTabs";
import { useTabSwipe } from "@/components/shell/useTabSwipe";
import { Role, useDisplayRole } from "@/hooks/useRole";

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

function neighbor(tabs: readonly TabItem[], current: number, direction: SwipeDirection): TabItem | undefined {
  if (current < 0) return undefined;
  return tabs[direction === "next" ? current + 1 : current - 1];
}

function TabsLayout() {
  const matches = useMatches();
  const navigate = useNavigate();
  const currentPath = matches[matches.length - 1]?.pathname ?? "/";
  const targetPath = useLocation({ select: (location) => location.pathname });
  const isAdmin = useDisplayRole() === Role.Admin;
  const visibleTabs = TABS.filter((tab) => !tab.adminOnly || isAdmin);
  const current = activeTabIndex(visibleTabs, targetPath);
  usePreloadTabs(visibleTabs);
  const [content, setContent] = useState<HTMLDivElement | null>(null);

  useTabSwipe(content, {
    canMove: (direction) => neighbor(visibleTabs, current, direction) !== undefined,
    onCommit: (direction, dx) => {
      const target = neighbor(visibleTabs, current, direction);
      if (!target) return;
      document.documentElement.style.setProperty("--swipe-dx", `${dx}px`);
      void navigate({
        to: target.to,
        viewTransition: { types: [direction === "next" ? "swipe-forward" : "swipe-back"] },
      });
    },
  });

  return (
    <AuthGuard>
      <div className="screen tabs-layout">
        <div className="tabs-content" ref={setContent}>
          <div className="tab-pane" key={currentPath}>
            <Outlet />
          </div>
        </div>
        <TabNav tabs={visibleTabs} currentPath={targetPath} />
      </div>
    </AuthGuard>
  );
}
