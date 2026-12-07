import type { Id } from "../../convex/_generated/dataModel";
import { describe, expect, it } from "vitest";
import {
  buildQueue,
  parseTagInput,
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
