import { Link, type LinkProps } from "@tanstack/react-router";
import { Logo, TabIcon, type TabIconName } from "./icons";

export type TabItem = {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  icon: TabIconName;
};

export function isTabActive(tab: TabItem, currentPath: string): boolean {
  return tab.to === "/" ? currentPath === "/" : currentPath.startsWith(tab.to);
}

type TabNavProps = {
  tabs: readonly TabItem[];
  currentPath: string;
};

export function TabNav({ tabs, currentPath }: Readonly<TabNavProps>) {
  return (
    <nav className="tab-bar" aria-label="Main">
      <div className="brand">
        <Logo />
      </div>
      <div className="tab-list">
        {tabs.map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            className="tab"
            aria-current={isTabActive(tab, currentPath) ? "page" : undefined}
            aria-label={tab.label}
            title={tab.label}
          >
            <TabIcon name={tab.icon} />
            <span aria-hidden="true">{tab.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
