import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import postcss from "postcss";

const root = postcss.parse(readFileSync("src/styles/global.css", "utf8"));

function declarations(selector: string): Map<string, string> {
  const found = new Map<string, string>();
  root.walkRules((rule) => {
    if (rule.parent?.type !== "root" || !rule.selectors.includes(selector)) return;
    rule.walkDecls((decl) => {
      found.set(decl.prop, decl.value);
    });
  });
  return found;
}

describe("mobile tab bar layout", () => {
  it("makes .tabs-content a bounded flex column", () => {
    const rule = declarations(".tabs-content");
    expect(rule.get("flex")).toBe("1");
    expect(rule.get("min-height")).toBe("0");
    expect(rule.get("display")).toBe("flex");
    expect(rule.get("flex-direction")).toBe("column");
  });

  it("makes the tab screen fill .tabs-content without a percentage height", () => {
    const rule = declarations(".tab-pane > .screen");
    expect(rule.get("flex")).toBe("1");
    expect(rule.get("min-height")).toBe("0");
    expect(rule.get("height")).toBe("auto");
  });

  it("keeps the tab layout as high as the visible viewport", () => {
    const rule = declarations(".tabs-layout");
    expect(rule.get("height")).toBe("100dvh");
    expect(rule.get("overflow")).toBe("hidden");
  });

  it("adds the bottom safe-area inset to the tab bar height", () => {
    expect(declarations(".tab-bar").get("height")).toContain("env(safe-area-inset-bottom");
  });

  it("slides one active plate between tabs with an interruptible clip-path transition", () => {
    const rule = declarations(".tab-list-active");
    expect(rule.get("clip-path")).toContain("var(--i)");
    expect(rule.get("transition")).toContain("clip-path");
    expect(declarations(".tab-list-active .tab").get("background")).toBe("var(--lead)");
  });

  it("names the tab content for view transitions and lets vertical scroll pass", () => {
    expect(declarations(".tabs-content").get("view-transition-name")).toBe("tab-pane");
    expect(declarations(".tab-pane").get("touch-action")).toBe("pan-y pinch-zoom");
  });

  it("turns the bar into a 232px rail from 900px", () => {
    let columns: string | undefined;
    root.walkAtRules("media", (media) => {
      if (!media.params.includes("900px")) return;
      media.walkRules((rule) => {
        if (rule.selectors.includes(".tabs-layout")) {
          rule.walkDecls("grid-template-columns", (decl) => {
            columns = decl.value;
          });
        }
      });
    });
    expect(columns).toBe("232px minmax(0, 1fr)");
  });
});
