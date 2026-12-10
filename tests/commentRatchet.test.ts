import { describe, expect, test } from "vitest";
import { countComments, growth, lowered, readBaseline, scan } from "../scripts/comment-ratchet.ts";

describe("comment ratchet", () => {
  test("counts line, block and JSX comments but not tool directives", () => {
    const source = [
      "// one",
      "/* two */",
      "// biome-ignore lint/style/noNonNullAssertion: reason",
      "export const a = <div>{/* three */}</div>;",
    ].join("\n");
    expect(countComments("a.tsx", source)).toBe(3);
  });

  test("a comment in a string is not a comment", () => {
    expect(countComments("a.ts", 'export const a = "// not a comment";')).toBe(0);
  });

  test("growth reports a file with more comments than its baseline", () => {
    expect(growth({ "a.ts": 3, "b.ts": 1 }, { "a.ts": 2, "b.ts": 1 })).toEqual([
      { file: "a.ts", count: 3, allowed: 2 },
    ]);
    expect(growth({ "new.ts": 1 }, {})).toEqual([{ file: "new.ts", count: 1, allowed: 0 }]);
  });

  test("lowered never raises a count and drops files with no comments", () => {
    expect(lowered({ "a.ts": 5, "b.ts": 0 }, { "a.ts": 2, "b.ts": 4 })).toEqual({ "a.ts": 2 });
  });

  test("no tracked file has more comments than the baseline", () => {
    expect(growth(scan(), readBaseline())).toEqual([]);
  });
});
