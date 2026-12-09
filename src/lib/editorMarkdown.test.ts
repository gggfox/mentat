import { describe, expect, it } from "vitest";
import {
  appendDiagram,
  diagramMarkdown,
  findDiagrams,
  replaceDiagram,
} from "./editorMarkdown";

const NOTE = 'Text\n\n![Flow](mentat-file:abc "excalidraw")\n\n![Photo](mentat-file:def)';

describe("findDiagrams", () => {
  it("finds only the links with the excalidraw title", () => {
    expect(findDiagrams(NOTE)).toEqual([
      { alt: "Flow", storageId: "abc", markdown: '![Flow](mentat-file:abc "excalidraw")' },
    ]);
  });
});

describe("diagramMarkdown", () => {
  it("writes the link format of ADR 0002 and cleans the alt text", () => {
    expect(diagramMarkdown("A [b]\nc", "mentat-file:id1")).toBe('![A  b  c](mentat-file:id1 "excalidraw")');
    expect(diagramMarkdown(" ", "mentat-file:id1")).toBe('![Diagram](mentat-file:id1 "excalidraw")');
  });
});

describe("appendDiagram and replaceDiagram", () => {
  it("adds a link as a new paragraph", () => {
    expect(appendDiagram("", "L")).toBe("L\n");
    expect(appendDiagram("Text\n", "L")).toBe("Text\n\nL\n");
  });

  it("replaces the old link in place", () => {
    const [old] = findDiagrams(NOTE);
    const link = diagramMarkdown("Flow", "mentat-file:xyz");
    expect(replaceDiagram(NOTE, old, link)).toBe(NOTE.replace("mentat-file:abc", "mentat-file:xyz"));
  });

  it("adds the link at the end when the old link is gone", () => {
    const [old] = findDiagrams(NOTE);
    expect(replaceDiagram("Text", old, "L")).toBe("Text\n\nL\n");
  });
});
