import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import { canOpenSection } from "@/components/shell/sections";
import { ScoreTable } from "./ScoreTable";
import { bookTitle, formatScore, studyError } from "./studyView";

describe("the Study screen", () => {
  it("opens only for an admin", () => {
    expect(canOpenSection("study", true)).toBe(true);
    expect(canOpenSection("study", false)).toBe(false);
  });

  it("shows a score of 0 as a number and no score as a dash", () => {
    expect([0, 3.5, null].map(formatScore)).toEqual(["0", "3.5", "–"]);
  });

  it("shows the message that the server gives", () => {
    expect(studyError(new ConvexError("The text is empty"))).toBe("The text is empty");
    expect(studyError(new Error("Offline"))).toBe("Offline");
    expect(bookTitle("")).toBe("Book without a title");
  });

  it("names each score and marks a weak Section with text", () => {
    const row = { sectionId: "1", location: "Ch. 1 > Water", pretest: 1, explainBack: null, posttest: 2, mark: "Weak" };
    const html = renderToStaticMarkup(createElement(ScoreTable, { caption: "Scores", rows: [row] }));
    expect(html).toContain('<td data-label="After">2</td>');
    expect(html).toContain('<td data-label="Explained">–</td>');
    expect(html).toContain("Weak</span>");
  });

  it("uses theme tokens and square corners only", () => {
    const css = readFileSync("src/components/study/study.css", "utf8");
    expect(css).not.toMatch(/border-radius|rgba?\(|var\(--color-/);
    expect(css.replace(/#fff\b/g, "")).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    for (const name of readdirSync("src/components/study").filter((file) => file.endsWith(".tsx"))) {
      expect(readFileSync(`src/components/study/${name}`, "utf8")).not.toMatch(/style=\{/);
    }
  });
});
