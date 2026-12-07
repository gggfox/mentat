import { describe, expect, it } from "vitest";
import { parseMarkdown } from "./markdown";

describe("parseMarkdown", () => {
  it("parses bold, italic and code", () => {
    expect(parseMarkdown("a **b** *c* `d`")).toEqual([
      {
        type: "paragraph",
        content: [
          { type: "text", text: "a " },
          { type: "bold", text: "b" },
          { type: "text", text: " " },
          { type: "italic", text: "c" },
          { type: "text", text: " " },
          { type: "code", text: "d" },
        ],
      },
    ]);
  });

  it("parses a list", () => {
    const [block] = parseMarkdown("- one\n- two");
    expect(block).toMatchObject({ type: "list", ordered: false });
  });

  it("keeps HTML as text", () => {
    expect(parseMarkdown("<b>x</b>")).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "<b>x</b>" }] },
    ]);
  });
});
