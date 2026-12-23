import { useState } from "react";
import { createFileRoute, Outlet, useLocation, useMatches, useNavigate } from "@tanstack/react-router";
import { AuthGuard } from "@/components/AuthGuard";
import { canOpenSection, MORE_TAB, sectionById } from "@/components/shell/sections";
import { activeTabIndex, TabNav, type TabItem } from "@/components/shell/TabNav";
import { resolvePins } from "@/components/shell/tabPins";
import { useSavedPins } from "@/components/shell/usePinnedTabs";
import type { SwipeDirection } from "@/components/shell/tabSwipe";
import { usePreloadTabs } from "@/components/shell/usePreloadTabs";
import { useTabSwipe } from "@/components/shell/useTabSwipe";
import { Role, useDisplayRole } from "@/hooks/useRole";

export const Route = createFileRoute("/_tabs")({
  component: TabsLayout,
});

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
  const savedPins = useSavedPins();
  const visibleTabs = resolvePins(savedPins, (id) => canOpenSection(id, isAdmin)).map(sectionById);
  const current = activeTabIndex(visibleTabs, targetPath);
  usePreloadTabs([...visibleTabs, MORE_TAB]);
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
        <TabNav pinned={visibleTabs} more={MORE_TAB} currentPath={targetPath} />
      </div>
    </AuthGuard>
  );
}
