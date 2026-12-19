import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STYLES = ["src/components/library/library.css", "src/components/editor/editor.css"];
const SOURCES = [
  "src/routes/_tabs/library.tsx",
  ...readdirSync("src/components/library")
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => `src/components/library/${name}`),
  ...readdirSync("src/components/editor")
    .filter((name) => name.endsWith(".tsx"))
    .map((name) => `src/components/editor/${name}`),
];

describe("blue Library and editor", () => {
  it.each(STYLES)("%s uses tokens and square corners only", (file) => {
    const css = readFileSync(file, "utf8");
    expect(css).not.toMatch(/border-radius:\s*[1-9]/);
    expect(css).not.toMatch(/rgba?\(/);
    expect(css).not.toMatch(/var\(--color-/);
    expect(css).not.toMatch(/--spice/);
    expect(css.replace(/#fff(fff)?\b/gi, "")).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it.each(SOURCES)("%s has no inline round corners or old colors", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(/borderRadius/);
    expect(source).not.toMatch(/colors\.(accent|card|border)/);
  });
});
