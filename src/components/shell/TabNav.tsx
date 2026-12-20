import type { CSSProperties } from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { Logo, TabIcon, type TabIconName } from "./icons";

export type TabItem = {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  icon: TabIconName;
};

export type TabMove = "tab-forward" | "tab-back";

export function isTabActive(tab: TabItem, currentPath: string): boolean {
  return tab.to === "/" ? currentPath === "/" : currentPath.startsWith(tab.to);
}

export function activeTabIndex(tabs: readonly TabItem[], currentPath: string): number {
  return tabs.findIndex((tab) => isTabActive(tab, currentPath));
}

export function tabMove(from: number, to: number): TabMove | false {
  if (from < 0 || to < 0 || from === to) return false;
  return to > from ? "tab-forward" : "tab-back";
}

function indicatorStyle(index: number, count: number): CSSProperties {
  const style: CSSProperties & Record<"--i" | "--n", number> = { "--i": index, "--n": count };
  return style;
}

type TabNavProps = {
  tabs: readonly TabItem[];
  currentPath: string;
};

export function TabNav({ tabs, currentPath }: Readonly<TabNavProps>) {
  const active = activeTabIndex(tabs, currentPath);
  return (
    <nav className="tab-bar" aria-label="Main">
      <div className="brand">
        <Logo />
      </div>
      <div className="tab-track">
        <div className="tab-list">
          {tabs.map((tab, index) => {
            const move = tabMove(active, index);
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className="tab"
                viewTransition={move ? { types: [move] } : false}
                aria-current={index === active ? "page" : undefined}
                aria-label={tab.label}
                title={tab.label}
              >
                <TabIcon name={tab.icon} />
                <span aria-hidden="true">{tab.label}</span>
              </Link>
            );
          })}
        </div>
        {active >= 0 && (
          <div className="tab-list tab-list-active" aria-hidden="true" style={indicatorStyle(active, tabs.length)}>
            {tabs.map((tab) => (
              <span key={tab.to} className="tab">
                <TabIcon name={tab.icon} />
                <span>{tab.label}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </nav>
  );
}
