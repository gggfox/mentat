import type { Id } from "../../convex/_generated/dataModel";
import { describe, expect, it } from "vitest";
import {
  buildQueue,
  multipleChoiceKeyAction,
  parseChoiceLines,
  parseTagInput,
  preselectedGrade,
  shuffleChoices,
  queueTags,
  reviewKeyAction,
  type QueueCard,
} from "./review";

const card = (id: string, tags: string[]): QueueCard => ({
  cardId: id as Id<"cards">,
  factId: id as Id<"facts">,
  prompt: "p",
  answer: "a",
  tags,
});

describe("reviewKeyAction", () => {
  it("shows the Back on Space or Enter", () => {
    expect(reviewKeyAction(" ", false)).toEqual({ type: "reveal" });
    expect(reviewKeyAction("Enter", false)).toEqual({ type: "reveal" });
  });

  it("ignores keys 1 to 4 before the Back shows", () => {
    expect(reviewKeyAction("1", false)).toBeNull();
  });

  it("grades with keys 1 to 4 after the Back shows", () => {
    expect(reviewKeyAction("1", true)).toEqual({ type: "grade", grade: "again" });
    expect(reviewKeyAction("2", true)).toEqual({ type: "grade", grade: "hard" });
    expect(reviewKeyAction("3", true)).toEqual({ type: "grade", grade: "good" });
    expect(reviewKeyAction("4", true)).toEqual({ type: "grade", grade: "easy" });
    expect(reviewKeyAction("5", true)).toBeNull();
  });
});

describe("queue", () => {
  const queue = {
    dueCards: [card("d1", ["a"]), card("d2", ["b"])],
    newCards: [card("n1", ["a", "b"])],
  };

  it("puts Due Cards before new Cards", () => {
    expect(buildQueue(queue, null).map((c) => c.cardId)).toEqual(["d1", "d2", "n1"]);
  });

  it("filters by Tag", () => {
    expect(buildQueue(queue, "b").map((c) => c.cardId)).toEqual(["d2", "n1"]);
  });

  it("lists the Tags once", () => {
    expect(queueTags(queue)).toEqual(["a", "b"]);
  });
});

describe("parseTagInput", () => {
  it("trims and removes duplicates and empty Tags", () => {
    expect(parseTagInput(" a, b ,a,,")).toEqual(["a", "b"]);
  });
});

describe("shuffleChoices", () => {
  const choices = ["A", "B", "C", "D"];

  it("keeps the same Choices and points to the correct one", () => {
    for (let answerIndex = 0; answerIndex < choices.length; answerIndex++) {
      for (let seed = 0; seed < 20; seed++) {
        let state = seed + 1;
        const random = () => {
          state = (state * 48271) % 2147483647;
          return state / 2147483647;
        };
        const result = shuffleChoices({ choices, answerIndex }, random);
        expect([...result.choices].sort()).toEqual(choices);
        expect(result.choices[result.answerIndex]).toBe(choices[answerIndex]);
      }
    }
  });

  it("changes the order with the random source", () => {
    const first = shuffleChoices({ choices, answerIndex: 0 }, () => 0);
    const second = shuffleChoices({ choices, answerIndex: 0 }, () => 0.99);
    expect(first.choices).not.toEqual(second.choices);
  });

  it("does not change the input", () => {
    shuffleChoices({ choices, answerIndex: 0 }, () => 0);
    expect(choices).toEqual(["A", "B", "C", "D"]);
  });
});

describe("preselectedGrade", () => {
  it("is Good when correct and Again when wrong", () => {
    expect(preselectedGrade(true)).toBe("good");
    expect(preselectedGrade(false)).toBe("again");
  });
});

describe("multipleChoiceKeyAction", () => {
  it("picks a Choice with keys 1 to the Choice count before the answer", () => {
    expect(multipleChoiceKeyAction("2", false, 3)).toEqual({ type: "pick", index: 1 });
    expect(multipleChoiceKeyAction("4", false, 3)).toBeNull();
    expect(multipleChoiceKeyAction("Enter", false, 3)).toBeNull();
  });

  it("grades with keys 1 to 4 and confirms with Enter after the answer", () => {
    expect(multipleChoiceKeyAction("4", true, 6)).toEqual({ type: "grade", grade: "easy" });
    expect(multipleChoiceKeyAction("Enter", true, 6)).toEqual({ type: "confirm" });
    expect(multipleChoiceKeyAction("5", true, 6)).toBeNull();
  });
});

describe("parseChoiceLines", () => {
  it("trims the lines and drops empty lines", () => {
    expect(parseChoiceLines(" A \n\n B\n  ")).toEqual(["A", "B"]);
  });
});
