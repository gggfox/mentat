import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { Logo, TabIcon, type TabIconName } from "./icons";
import { activeTabIndex, isTabActive, tabMove, type TabItem } from "./TabNav";

const TRIPS: TabItem = { to: "/", label: "Trips", icon: "trips" };
const WEIGHT: TabItem = { to: "/weight", label: "Weight", icon: "weight" };

describe("tab bar", () => {
  it("marks Trips active only on the root path", () => {
    expect(isTabActive(TRIPS, "/")).toBe(true);
    expect(isTabActive(TRIPS, "/weight")).toBe(false);
  });

  it("marks a tab active on its path and below it", () => {
    expect(isTabActive(WEIGHT, "/weight")).toBe(true);
    expect(isTabActive(WEIGHT, "/weight/history")).toBe(true);
    expect(isTabActive(WEIGHT, "/")).toBe(false);
  });

  it("finds the active tab and the direction of a tab change", () => {
    expect(activeTabIndex([TRIPS, WEIGHT], "/weight")).toBe(1);
    expect(activeTabIndex([TRIPS, WEIGHT], "/trip/abc")).toBe(-1);
    expect(tabMove(0, 2)).toBe("tab-forward");
    expect(tabMove(3, 1)).toBe("tab-back");
    expect(tabMove(1, 1)).toBe(false);
    expect(tabMove(-1, 1)).toBe(false);
  });

  it("draws an icon for every tab, hidden from screen readers", () => {
    const names: TabIconName[] = ["trips", "habits", "review", "weight", "library", "profile"];
    for (const name of names) {
      const html = renderToStaticMarkup(createElement(TabIcon, { name }));
      expect(html).toContain("<path");
      expect(html).toContain('aria-hidden="true"');
    }
  });

  it("names the logo for screen readers", () => {
    expect(renderToStaticMarkup(createElement(Logo))).toContain('aria-label="Mentat"');
  });
});
