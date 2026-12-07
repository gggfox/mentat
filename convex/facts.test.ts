// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage } from "./lib";
import { DocumentStatus } from "./library/document";
import { TagError } from "./library/tag";
import { FactError, FactType, MAX_FIELD_LENGTH } from "./review/fact";
import { ScheduleState } from "./review/validators";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "user";
const OTHER_USER = "other-user";
const NOW = Date.UTC(2026, 11, 6, 12);

const basicFact: {
  type: FactType;
  front: string;
  back: string;
  tags: string[];
} = {
  type: FactType.Basic,
  front: "What is FSRS?",
  back: "A spaced repetition scheduler",
  tags: ["learning"],
};

function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    user: t.withIdentity({ subject: USER }),
    otherUser: t.withIdentity({ subject: OTHER_USER }),
  };
}

type TestConvex = ReturnType<typeof setup>["t"];

function getFactTagNames(t: TestConvex, factId: Id<"facts">) {
  return t.run(async (ctx) => {
    const links = await ctx.db
      .query("factTags")
      .withIndex("by_factId_and_position", (q) => q.eq("factId", factId))
      .collect();
    const names: string[] = [];
    for (const link of links) names.push((await ctx.db.get(link.tagId))!.name);
    return names;
  });
}

function getCards(t: TestConvex, factId: Id<"facts">) {
  return t.run((ctx) =>
    ctx.db
      .query("cards")
      .withIndex("by_factId", (q) => q.eq("factId", factId))
      .collect()
  );
}

function getReviews(t: TestConvex, cardId: Id<"cards">) {
  return t.run((ctx) =>
    ctx.db
      .query("reviews")
      .withIndex("by_cardId", (q) => q.eq("cardId", cardId))
      .collect()
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("facts.create", () => {
  it("makes one new Card that is Due now for a Basic Fact", async () => {
    const { t, user } = setup();

    const factId = await user.mutation(api.facts.create, basicFact);

    const cards = await getCards(t, factId);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      userId: USER,
      direction: "frontToBack",
      paused: false,
      schedule: { state: ScheduleState.New, dueAt: NOW, reps: 0 },
    });
  });

  it("makes two Cards for a Basic and reverse Fact", async () => {
    const { t, user } = setup();

    const factId = await user.mutation(api.facts.create, {
      ...basicFact,
      type: FactType.BasicReverse,
    });

    const cards = await getCards(t, factId);
    expect(cards.map((card) => card.direction).sort()).toEqual([
      "backToFront",
      "frontToBack",
    ]);
  });

  it("trims the fields and saves the Tags as Tag links in order", async () => {
    const { t, user } = setup();

    const factId = await user.mutation(api.facts.create, {
      ...basicFact,
      front: "  front  ",
      tags: [" b ", "a"],
    });

    const fact = await t.run((ctx) => ctx.db.get(factId));
    expect(fact?.front).toBe("front");
    expect(fact?.tags).toBeUndefined();
    expect(await getFactTagNames(t, factId)).toEqual(["b", "a"]);
  });

  it("uses the Tag of the user that has the same name", async () => {
    const { t, user } = setup();
    await user.mutation(api.facts.create, { ...basicFact, tags: ["Learning"] });

    await user.mutation(api.facts.create, { ...basicFact, tags: ["learning"] });

    const tags = await t.run((ctx) => ctx.db.query("tags").collect());
    expect(tags).toMatchObject([{ userId: USER, name: "Learning", key: "learning" }]);
  });

  it("accepts a field with exactly the maximum length", async () => {
    const { user } = setup();

    await expect(
      user.mutation(api.facts.create, {
        ...basicFact,
        back: "x".repeat(MAX_FIELD_LENGTH),
      })
    ).resolves.toBeDefined();
  });

  it.each([
    ["an empty Front", { front: "   " }, FactError.EmptyFront],
    ["an empty Back", { back: "" }, FactError.EmptyBack],
    ["a long Front", { front: "x".repeat(MAX_FIELD_LENGTH + 1) }, FactError.FieldTooLong],
    ["a long Back", { back: "x".repeat(MAX_FIELD_LENGTH + 1) }, FactError.FieldTooLong],
    ["no Tags", { tags: [] }, TagError.TooFewTags],
    ["an empty Tag", { tags: ["a", " "] }, TagError.TooFewTags],
    ["six Tags", { tags: ["1", "2", "3", "4", "5", "6"] }, TagError.TooManyTags],
    ["a long Tag", { tags: ["x".repeat(51)] }, TagError.TagTooLong],
    ["a repeated Tag", { tags: ["a", " A"] }, TagError.RepeatedTag],
    ["a Quote without a Document", { quote: "text" }, FactError.QuoteWithoutDocument],
  ])("refuses %s", async (_name, change, error) => {
    const { t, user } = setup();

    await expect(
      user.mutation(api.facts.create, { ...basicFact, ...change })
    ).rejects.toThrow(error);

    expect(await t.run((ctx) => ctx.db.query("facts").collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("tags").collect())).toEqual([]);
  });

  it("stores a Quote from a Document of the user", async () => {
    const { t, user } = setup();
    const documentId = await t.run((ctx) =>
      ctx.db.insert("documents", {
        userId: USER,
        url: "https://example.com",
        cleanUrl: "https://example.com",
        kind: "webPage",
        status: DocumentStatus.Ready,
      })
    );

    const factId = await user.mutation(api.facts.create, {
      ...basicFact,
      documentId,
      quote: "a quote",
    });

    const fact = await t.run((ctx) => ctx.db.get(factId));
    expect(fact).toMatchObject({ documentId, quote: "a quote" });
  });

  it("refuses a long Quote", async () => {
    const { t, user } = setup();
    const documentId = await t.run((ctx) =>
      ctx.db.insert("documents", {
        userId: USER,
        url: "https://example.com",
        cleanUrl: "https://example.com",
        kind: "webPage",
        status: DocumentStatus.Ready,
      })
    );

    await expect(
      user.mutation(api.facts.create, {
        ...basicFact,
        documentId,
        quote: "x".repeat(MAX_FIELD_LENGTH + 1),
      })
    ).rejects.toThrow(FactError.FieldTooLong);
  });

  it("refuses a Document of another user", async () => {
    const { t, user } = setup();
    const documentId = await t.run((ctx) =>
      ctx.db.insert("documents", {
        userId: OTHER_USER,
        url: "https://example.com",
        cleanUrl: "https://example.com",
        kind: "webPage",
        status: DocumentStatus.Ready,
      })
    );

    await expect(
      user.mutation(api.facts.create, { ...basicFact, documentId })
    ).rejects.toThrow(ErrorMessage.DocumentNotFound);
  });

  it("refuses a user who is not signed in", async () => {
    const { t } = setup();

    await expect(t.mutation(api.facts.create, basicFact)).rejects.toThrow(
      ErrorMessage.NotAuthenticated
    );
  });
});

describe("facts.update", () => {
  it("changes the fields and keeps the schedule of the Card", async () => {
    const { t, user } = setup();
    const factId = await user.mutation(api.facts.create, basicFact);
    const [card] = await getCards(t, factId);
    await user.mutation(api.cards.grade, { id: card._id, grade: "good" });
    const [graded] = await getCards(t, factId);

    await user.mutation(api.facts.update, {
      id: factId,
      ...basicFact,
      front: "A new front",
    });

    const fact = await t.run((ctx) => ctx.db.get(factId));
    expect(fact?.front).toBe("A new front");
    expect(await getCards(t, factId)).toEqual([graded]);
  });

  it("adds the reverse Card when the type changes to Basic and reverse", async () => {
    const { t, user } = setup();
    const factId = await user.mutation(api.facts.create, basicFact);
    const [card] = await getCards(t, factId);
    await user.mutation(api.cards.grade, { id: card._id, grade: "good" });
    const [graded] = await getCards(t, factId);

    await user.mutation(api.facts.update, {
      id: factId,
      ...basicFact,
      type: FactType.BasicReverse,
    });

    const cards = await getCards(t, factId);
    expect(cards).toHaveLength(2);
    expect(cards).toContainEqual(graded);
    expect(cards.find((c) => c.direction === "backToFront")?.schedule).toMatchObject({
      state: ScheduleState.New,
    });
  });

  it("deletes the reverse Card and its Reviews when the type changes to Basic", async () => {
    const { t, user } = setup();
    const factId = await user.mutation(api.facts.create, {
      ...basicFact,
      type: FactType.BasicReverse,
    });
    const cards = await getCards(t, factId);
    const reverse = cards.find((c) => c.direction === "backToFront")!;
    const forward = cards.find((c) => c.direction === "frontToBack")!;
    await user.mutation(api.cards.grade, { id: reverse._id, grade: "good" });

    await user.mutation(api.facts.update, { id: factId, ...basicFact });

    expect(await getCards(t, factId)).toEqual([forward]);
    expect(await getReviews(t, reverse._id)).toEqual([]);
  });

  it("replaces the Tag links and removes the old Tag strings", async () => {
    const { t, user } = setup();
    const factId = await t.run((ctx) =>
      ctx.db.insert("facts", { userId: USER, ...basicFact, tags: ["old"] })
    );

    await user.mutation(api.facts.update, { id: factId, ...basicFact, tags: ["b", "a"] });
    await user.mutation(api.facts.update, { id: factId, ...basicFact, tags: ["a", "c"] });

    expect(await getFactTagNames(t, factId)).toEqual(["a", "c"]);
    expect((await t.run((ctx) => ctx.db.get(factId)))?.tags).toBeUndefined();
  });

  it("refuses a Fact of another user", async () => {
    const { user, otherUser } = setup();
    const factId = await user.mutation(api.facts.create, basicFact);

    await expect(
      otherUser.mutation(api.facts.update, { id: factId, ...basicFact })
    ).rejects.toThrow(ErrorMessage.FactNotFound);
  });

  it("refuses a change that breaks a limit", async () => {
    const { user } = setup();
    const factId = await user.mutation(api.facts.create, basicFact);

    await expect(
      user.mutation(api.facts.update, { id: factId, ...basicFact, tags: [] })
    ).rejects.toThrow(TagError.TooFewTags);
  });
});

describe("facts.remove", () => {
  it("deletes the Fact, its Cards, and their Reviews", async () => {
    const { t, user } = setup();
    const factId = await user.mutation(api.facts.create, {
      ...basicFact,
      type: FactType.BasicReverse,
    });
    for (const card of await getCards(t, factId)) {
      await user.mutation(api.cards.grade, { id: card._id, grade: "again" });
    }

    await user.mutation(api.facts.remove, { id: factId });

    const rows = await t.run(async (ctx) => ({
      facts: await ctx.db.query("facts").collect(),
      cards: await ctx.db.query("cards").collect(),
      reviews: await ctx.db.query("reviews").collect(),
      factTags: await ctx.db.query("factTags").collect(),
    }));
    expect(rows).toEqual({ facts: [], cards: [], reviews: [], factTags: [] });
  });

  it("refuses a Fact of another user", async () => {
    const { user, otherUser } = setup();
    const factId = await user.mutation(api.facts.create, basicFact);

    await expect(
      otherUser.mutation(api.facts.remove, { id: factId })
    ).rejects.toThrow(ErrorMessage.FactNotFound);
  });
});

describe("Multiple choice Facts", () => {
  const multipleChoiceFact = {
    type: FactType.MultipleChoice,
    front: "Which scheduler does Mentat use?",
    choices: [" SM-2 ", "FSRS", "Leitner"],
    answerIndex: 1,
    explanation: " FSRS models memory. ",
    tags: ["learning"],
  };

  it("makes one Card and saves the correct Choice as the Back", async () => {
    const { t, user } = setup();

    const factId = await user.mutation(api.facts.create, multipleChoiceFact);

    const fact = await t.run((ctx) => ctx.db.get(factId));
    expect(fact).toMatchObject({
      back: "FSRS",
      choices: ["SM-2", "FSRS", "Leitner"],
      answerIndex: 1,
      explanation: "FSRS models memory.",
    });
    expect(await getCards(t, factId)).toHaveLength(1);
  });

  it("accepts 2 and 6 Choices and refuses 1 and 7", async () => {
    const { user } = setup();
    const make = (count: number) =>
      user.mutation(api.facts.create, {
        ...multipleChoiceFact,
        choices: Array.from({ length: count }, (_, i) => `Choice ${i}`),
        answerIndex: 0,
      });

    await make(2);
    await make(6);
    await expect(make(1)).rejects.toThrow(FactError.ChoiceCount);
    await expect(make(7)).rejects.toThrow(FactError.ChoiceCount);
  });

  it("refuses missing Choices, empty and duplicate Choices", async () => {
    const { user } = setup();
    const { choices: _choices, ...withoutChoices } = multipleChoiceFact;

    await expect(user.mutation(api.facts.create, withoutChoices)).rejects.toThrow(
      FactError.ChoiceCount
    );
    await expect(
      user.mutation(api.facts.create, { ...multipleChoiceFact, choices: ["A", " "] })
    ).rejects.toThrow(FactError.EmptyChoice);
    await expect(
      user.mutation(api.facts.create, { ...multipleChoiceFact, choices: ["A", " A "] })
    ).rejects.toThrow(FactError.DuplicateChoice);
  });

  it("refuses an Answer that is not the index of a Choice", async () => {
    const { user } = setup();

    for (const answerIndex of [-1, 3, 1.5, undefined]) {
      await expect(
        user.mutation(api.facts.create, { ...multipleChoiceFact, answerIndex })
      ).rejects.toThrow(FactError.AnswerOutOfRange);
    }
  });

  it("refuses Choices on a Basic Fact", async () => {
    const { user } = setup();

    await expect(
      user.mutation(api.facts.create, { ...basicFact, choices: ["A", "B"] })
    ).rejects.toThrow(FactError.ChoicesOnWrongType);
  });

  it("refuses a Choice that is too long", async () => {
    const { user } = setup();

    await expect(
      user.mutation(api.facts.create, {
        ...multipleChoiceFact,
        choices: ["A", "x".repeat(MAX_FIELD_LENGTH + 1)],
        answerIndex: 0,
      })
    ).rejects.toThrow(FactError.FieldTooLong);
  });

  it("clears the Choices when the Fact changes to Basic", async () => {
    const { t, user } = setup();
    const id = await user.mutation(api.facts.create, multipleChoiceFact);

    await user.mutation(api.facts.update, { id, ...basicFact });

    const fact = await t.run((ctx) => ctx.db.get(id));
    expect(fact?.choices).toBeUndefined();
    expect(fact?.answerIndex).toBeUndefined();
    expect(await getCards(t, id)).toHaveLength(1);
  });

  it("puts the Choices in the review queue", async () => {
    const { user } = setup();
    await user.mutation(api.facts.create, multipleChoiceFact);

    const queue = await user.query(api.cards.due, { dayStart: NOW - 1000 });

    expect(queue.newCards[0]).toMatchObject({
      prompt: multipleChoiceFact.front,
      multipleChoice: { choices: ["SM-2", "FSRS", "Leitner"], answerIndex: 1 },
    });
  });
});
