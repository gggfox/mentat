import { describe, expect, it } from "vitest";
import { buildPdf } from "../../tests/pdfFixture";
import { extractPages, openPdf, readOutline } from "./pdf";

const LONG = "This page has enough words to count as a page with real text in it.";

describe("PDF reading", () => {
  it("reads the text of each page", async () => {
    const pdf = await openPdf(buildPdf([`${LONG} One`, "", `${LONG} Three`]));
    expect(pdf.numPages).toBe(3);
    const pages = await extractPages(pdf, 0, 3);
    expect(pages[0]).toContain("One");
    expect(pages[1]).toBe("");
    expect(pages[2]).toContain("Three");
  });

  it("reads the chapters of the chapter data", async () => {
    const pdf = await openPdf(
      buildPdf(
        [LONG, LONG, LONG, LONG],
        [
          { title: "Start", page: 0 },
          { title: "Middle", page: 2 },
        ]
      )
    );
    expect(await readOutline(pdf)).toEqual([
      { title: "Start", startPage: 0 },
      { title: "Middle", startPage: 2 },
    ]);
  });

  it("gives an empty list for a PDF with no chapter data", async () => {
    const pdf = await openPdf(buildPdf([LONG]));
    expect(await readOutline(pdf)).toEqual([]);
  });

  it("refuses a file that is not a PDF", async () => {
    await expect(openPdf(new TextEncoder().encode("hello world"))).rejects.toThrow(
      "not a PDF"
    );
  });
});
