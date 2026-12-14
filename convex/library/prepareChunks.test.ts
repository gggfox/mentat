import { describe, expect, it } from "vitest";
import { DocumentKind } from "./document";
import { chunkBatches, embeddingInputs, prepareChunks } from "./prepareChunks";

describe("prepareChunks", () => {
  it("makes one Chunk for each short Section", () => {
    const { sections, chunks } = prepareChunks(
      DocumentKind.WebPage,
      "# Cats\n\nAll about cats.\n\n# Dogs\n\nAll about dogs.",
    );
    expect(sections.map((section) => section.heading)).toEqual(["Cats", "Dogs"]);
    expect(chunks.map((chunk) => [chunk.sectionIndex, chunk.order, chunk.text])).toEqual([
      [0, 0, "All about cats."],
      [1, 0, "All about dogs."],
    ]);
  });

  it("returns no Section for an empty text", () => {
    expect(prepareChunks(DocumentKind.WebPage, "  \n ")).toEqual({ sections: [], chunks: [] });
  });

  it("builds the embedding inputs with the title and the heading", () => {
    const prepared = prepareChunks(DocumentKind.WebPage, "# Cats\n\nAll about cats.");
    const [input] = embeddingInputs("Pets", prepared);
    expect(input).toContain("Pets");
    expect(input).toContain("Cats");
    expect(input).toContain("All about cats.");
  });

  it("splits the Chunks into batches with their Section and vector", () => {
    const prepared = prepareChunks(DocumentKind.WebPage, "# A\n\nOne.\n\n# B\n\nTwo.\n\n# C\n\nThree.");
    const sectionIds = ["s0", "s1", "s2"];
    const batches = chunkBatches(prepared, sectionIds, [[1], [2], [3]], 2);
    expect(batches.map((batch) => batch.length)).toEqual([2, 1]);
    expect(batches[1]?.[0]).toEqual({ sectionId: "s2", text: "Three.", order: 0, embedding: [3] });
  });

  it("throws when a vector is missing", () => {
    const prepared = prepareChunks(DocumentKind.WebPage, "# A\n\nOne.");
    expect(() => chunkBatches(prepared, [], [[1]], 2)).toThrow("no Section");
  });
});
