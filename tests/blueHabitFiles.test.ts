import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STYLE = "src/components/habit-tracker/habit.css";
const SOURCES = readdirSync("src/components/habit-tracker")
  .filter((name) => name.endsWith(".tsx"))
  .map((name) => `src/components/habit-tracker/${name}`);

describe("blue Habits tab", () => {
  it("uses tokens and square corners only", () => {
    const css = readFileSync(STYLE, "utf8");
    expect(css).not.toMatch(/border-radius:\s*[1-9]/);
    expect(css).not.toMatch(/rgba?\(/);
    expect(css).not.toMatch(/var\(--color-/);
    expect(css).not.toMatch(/--spice/);
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it.each(SOURCES)("%s has no inline round corners or old colors", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).not.toMatch(/borderRadius/);
    expect(source).not.toMatch(/useTheme|colors\./);
  });
});
