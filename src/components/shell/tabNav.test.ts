import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { Logo, TabIcon, type TabIconName } from "./icons";
import { activeTabIndex, barActiveIndex, isTabActive, tabMove, type TabItem } from "./TabNav";
import { movePin, parseSavedPins, replacePin, resolvePins } from "./tabPins";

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
    const names: TabIconName[] = [
      "trips",
      "habits",
      "review",
      "weight",
      "library",
      "study",
      "bookmarks",
      "profile",
      "more",
    ];
    for (const name of names) {
      const html = renderToStaticMarkup(createElement(TabIcon, { name }));
      expect(html).toContain("<path");
      expect(html).toContain('aria-hidden="true"');
    }
  });

  it("names the logo for screen readers", () => {
    expect(renderToStaticMarkup(createElement(Logo))).toContain('aria-label="Mentat"');
  });

  it("marks a pinned tab active for a pinned route", () => {
    expect(barActiveIndex([TRIPS, WEIGHT], "/weight/history")).toBe(1);
    expect(barActiveIndex([TRIPS, WEIGHT], "/")).toBe(0);
  });

  it("marks More active for a route that is not pinned", () => {
    expect(barActiveIndex([TRIPS, WEIGHT], "/profile")).toBe(2);
    expect(barActiveIndex([TRIPS, WEIGHT], "/more")).toBe(2);
  });
});

describe("pinned tabs", () => {
  const all = () => true;

  it("uses the default list until the user chooses", () => {
    expect(resolvePins(null, all)).toEqual(["trips", "habits", "review", "weight"]);
  });

  it("keeps the order that the user saved", () => {
    expect(resolvePins(["profile", "weight", "trips", "habits"], all)).toEqual([
      "profile",
      "weight",
      "trips",
      "habits",
    ]);
  });

  it("drops a section the user cannot open and fills from the default list", () => {
    const noLibrary = (id: string) => id !== "library";
    expect(resolvePins(["library", "profile", "weight", "trips"], noLibrary)).toEqual([
      "profile",
      "weight",
      "trips",
      "habits",
    ]);
  });

  it("reads saved data that may be wrong", () => {
    expect(parseSavedPins("admin")).toBeNull();
    expect(parseSavedPins(["trips", "trips", "nope", "weight"])).toEqual(["trips", "weight"]);
  });

  it("moves and replaces a pin", () => {
    const pins = ["trips", "habits", "review", "weight"] as const;
    expect(movePin(pins, 0, 1)).toEqual(["habits", "trips", "review", "weight"]);
    expect(movePin(pins, 0, -1)).toEqual([...pins]);
    expect(replacePin(pins, "review", "profile")).toEqual(["trips", "habits", "profile", "weight"]);
  });
});
