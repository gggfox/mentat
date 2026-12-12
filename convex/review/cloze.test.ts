import { describe, expect, it } from "vitest";
import { clozeIndexes, renderClozeAnswer, renderClozeQuestion } from "./cloze";

const TEXT = "It divides by {{c1::sqrt of d_k}} before the {{c2::softmax::function}}. Again {{c1::sqrt of d_k}}.";

describe("clozeIndexes", () => {
  it("lists each number once, in order", () => {
    expect(clozeIndexes("{{c2::b}} {{c1::a}} {{c2::c}}")).toEqual([1, 2]);
  });

  it("ignores text that is not a hidden part", () => {
    expect(clozeIndexes("{{c0::a}} {{x1::b}} {{c1:a}} plain")).toEqual([]);
  });
});

describe("renderClozeQuestion", () => {
  it("hides every part of the active number and shows the other parts", () => {
    expect(renderClozeQuestion(TEXT, 1)).toBe("It divides by **[...]** before the softmax. Again **[...]**.");
  });

  it("shows the hint in place of the dots", () => {
    expect(renderClozeQuestion(TEXT, 2)).toBe(
      "It divides by sqrt of d_k before the **[function]**. Again sqrt of d_k.",
    );
  });
});

describe("renderClozeAnswer", () => {
  it("shows the active part in bold", () => {
    expect(renderClozeAnswer(TEXT, 2)).toBe("It divides by sqrt of d_k before the **softmax**. Again sqrt of d_k.");
  });
});
