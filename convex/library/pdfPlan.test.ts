import { describe, expect, it } from "vitest";
import {
  PDF_LIMITS,
  buildDocumentText,
  cleanPageText,
  isScanned,
  planSections,
  titleFromFileName,
} from "./pdfPlan";
import { splitSections } from "./chunker";

describe("planSections", () => {
  it("makes one Section for each chapter, and a Section for the front matter", () => {
    const plan = planSections(
      [
        { title: "One", startPage: 2 },
        { title: "Two", startPage: 6 },
      ],
      10
    );
    expect(plan).toEqual([
      { heading: "Front matter", startPage: 0, endPage: 1 },
      { heading: "One", startPage: 2, endPage: 5 },
      { heading: "Two", startPage: 6, endPage: 9 },
    ]);
  });

  it("divides a long chapter into parts", () => {
    const plan = planSections(
      [
        { title: "Long", startPage: 0 },
        { title: "Short", startPage: 60 },
      ],
      70
    );
    const parts = plan.filter((section) => section.heading.startsWith("Long"));
    expect(parts.map((part) => part.heading)).toEqual([
      "Long (part 1 of 3)",
      "Long (part 2 of 3)",
      "Long (part 3 of 3)",
    ]);
    expect(parts[0].startPage).toBe(0);
    expect(parts[2].endPage).toBe(59);
    for (const part of parts) {
      expect(part.endPage - part.startPage + 1).toBeLessThanOrEqual(
        PDF_LIMITS.maxPagesPerPart
      );
    }
  });

  it("makes Sections of a fixed number of pages when the PDF has no chapters", () => {
    const plan = planSections([], 25);
    expect(plan.map((section) => section.heading)).toEqual([
      "Pages 1-10",
      "Pages 11-20",
      "Pages 21-25",
    ]);
  });

  it("uses fixed Sections for one chapter only, and drops bad entries", () => {
    expect(planSections([{ title: "Only", startPage: 0 }], 12)).toHaveLength(2);
    const plan = planSections(
      [
        { title: "A", startPage: 0 },
        { title: "Same page", startPage: 0 },
        { title: "Outside", startPage: 99 },
        { title: "  ", startPage: 3 },
        { title: "B", startPage: 5 },
      ],
      8
    );
    expect(plan.map((section) => section.heading)).toEqual(["A", "B"]);
  });

  it("covers every page once", () => {
    const plan = planSections(
      [
        { title: "A", startPage: 3 },
        { title: "B", startPage: 90 },
      ],
      130
    );
    const pages = plan.flatMap((s) =>
      Array.from({ length: s.endPage - s.startPage + 1 }, (_, i) => s.startPage + i)
    );
    expect(pages).toEqual(Array.from({ length: 130 }, (_, i) => i));
  });
});

describe("text helpers", () => {
  it("joins the lines of a page and repairs split words", () => {
    expect(cleanPageText("A long sen-\ntence on\ntwo lines.")).toBe(
      "A long sentence on two lines."
    );
  });

  it("protects a page that starts like a heading", () => {
    const text = buildDocumentText(
      [{ heading: "S", startPage: 0, endPage: 0 }],
      [cleanPageText("# not a heading")]
    );
    expect(splitSections(text)).toEqual([{ heading: "S", body: "\\# not a heading" }]);
  });

  it("builds one heading for each Section and skips empty pages", () => {
    const text = buildDocumentText(
      [
        { heading: "A", startPage: 0, endPage: 1 },
        { heading: "B", startPage: 2, endPage: 2 },
      ],
      ["one", "", "three"]
    );
    expect(splitSections(text)).toEqual([
      { heading: "A", body: "one" },
      { heading: "B", body: "three" },
    ]);
  });

  it("finds a scanned PDF", () => {
    expect(isScanned(0, 5)).toBe(true);
    expect(isScanned(1, 100)).toBe(true);
    expect(isScanned(10, 100)).toBe(false);
    expect(isScanned(1, 5)).toBe(false);
  });

  it("makes a title from the file name", () => {
    expect(titleFromFileName("C:\\docs\\My Book.PDF")).toBe("My Book");
    expect(titleFromFileName(".pdf")).toBe("PDF");
  });
});
