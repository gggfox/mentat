import { describe, expect, it } from "vitest";
import {
  CHUNKER_CONFIG,
  chunkDocument,
  chunkText,
  countTokens,
  embeddingInput,
  splitSections,
} from "./chunker";

/** A small config, so that the tests can use short texts. 1 token = 1 character. */
const SMALL = { targetTokens: 100, overlapRatio: 0.2, charsPerToken: 1 };

/** Makes a paragraph of exactly `length` characters. */
function paragraph(letter: string, length: number): string {
  return letter.repeat(length);
}

describe("splitSections", () => {
  it("splits the text at each heading and removes the # marks", () => {
    const sections = splitSections(
      "Intro text\n\n# First\n\nOne\n\n## Second\n\nTwo"
    );
    expect(sections).toEqual([
      { heading: "", body: "Intro text" },
      { heading: "First", body: "One" },
      { heading: "Second", body: "Two" },
    ]);
  });

  it("removes a heading that has no text below it", () => {
    expect(splitSections("# Empty\n\n# Full\n\nText")).toEqual([
      { heading: "Full", body: "Text" },
    ]);
  });

  it("does not read a # inside a line as a heading", () => {
    expect(splitSections("Issue #6 is open")).toEqual([
      { heading: "", body: "Issue #6 is open" },
    ]);
  });
});

describe("chunkText", () => {
  it("keeps a short text in one Chunk", () => {
    expect(chunkText("One.\n\nTwo.", SMALL)).toEqual(["One.\n\nTwo."]);
  });

  it("starts a new Chunk at a paragraph when the target is reached", () => {
    const a = paragraph("a", 60);
    const b = paragraph("b", 60);
    expect(chunkText(`${a}\n\n${b}`, SMALL)).toEqual([a, b]);
  });

  it("repeats the last paragraph when it fits in the overlap", () => {
    const a = paragraph("a", 70);
    const b = paragraph("b", 15);
    const c = paragraph("c", 70);
    // The overlap is 20 tokens, so "b" (15) goes into the second Chunk too.
    expect(chunkText(`${a}\n\n${b}\n\n${c}`, SMALL)).toEqual([
      `${a}\n\n${b}`,
      `${b}\n\n${c}`,
    ]);
  });

  it("splits a long paragraph into sentences", () => {
    const sentences = Array.from({ length: 6 }, (_, i) => `Sentence ${i} ${"x".repeat(30)}.`);
    const chunks = chunkText(sentences.join(" "), SMALL);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(countTokens(chunk, SMALL)).toBeLessThanOrEqual(SMALL.targetTokens + 4);
    }
    expect(chunks[0].startsWith("Sentence 0")).toBe(true);
    expect(chunks.at(-1)!.endsWith(`${"x".repeat(30)}.`)).toBe(true);
  });

  it("cuts a sentence that is longer than the target", () => {
    const chunks = chunkText(paragraph("z", 250), SMALL);
    expect(chunks).toEqual([
      paragraph("z", 100),
      paragraph("z", 100),
      paragraph("z", 50),
    ]);
  });

  it("returns no Chunks for empty text", () => {
    expect(chunkText("  \n\n ", SMALL)).toEqual([]);
  });
});

describe("chunkDocument", () => {
  it("numbers the Sections in order and skips empty ones", () => {
    const sections = chunkDocument("# A\n\n# B\n\nText B\n\n# C\n\nText C", SMALL);
    expect(sections).toEqual([
      { heading: "B", order: 0, chunks: ["Text B"] },
      { heading: "C", order: 1, chunks: ["Text C"] },
    ]);
  });

  it("uses the default config of 400 tokens with 15% overlap", () => {
    expect(CHUNKER_CONFIG).toMatchObject({ targetTokens: 400, overlapRatio: 0.15 });
    const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i}. ${"word ".repeat(40)}`).join("\n\n");
    const [section] = chunkDocument(text);
    expect(section.chunks.length).toBeGreaterThan(1);
    for (const chunk of section.chunks) {
      expect(countTokens(chunk)).toBeLessThanOrEqual(CHUNKER_CONFIG.targetTokens + 1);
    }
  });
});

describe("embeddingInput", () => {
  it("starts with the Document title and the Section heading", () => {
    expect(embeddingInput("A book", "Chapter 1", "The text")).toBe(
      "A book\n\nChapter 1\n\nThe text"
    );
  });

  it("leaves out an empty heading", () => {
    expect(embeddingInput("A book", "", "The text")).toBe("A book\n\nThe text");
  });
});
