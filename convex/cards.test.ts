// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DUE_CARDS_PER_DAY, NEW_CARDS_PER_DAY } from "./cards";
import { ErrorMessage } from "./lib";
import { FactType } from "./review/fact";
import { ScheduleState, type Schedule } from "./review/validators";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "user";
const OTHER_USER = "other-user";
const DAY_START = Date.UTC(2026, 11, 6);
const NOW = DAY_START + 12 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

const basicFact: {
  type: FactType;
  front: string;
  back: string;
  tags: string[];
} = {
  type: FactType.Basic,
  front: "Front",
  back: "Back",
  tags: ["tag"],
};

function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    user: t.withIdentity({ subject: USER }),
    otherUser: t.withIdentity({ subject: OTHER_USER }),
  };
}

type Test = ReturnType<typeof setup>;

async function createCard({ t, user }: Test, fact = basicFact) {
  const factId = await user.mutation(api.facts.create, fact);
  const [card] = await t.run((ctx) =>
    ctx.db
      .query("cards")
      .withIndex("by_factId", (q) => q.eq("factId", factId))
      .collect()
  );
  return card;
}

const reviewSchedule: Schedule = {
  state: ScheduleState.Review,
  scheduleStatus: "review",
  dueAt: NOW - DAY,
  lastReviewAt: NOW - 11 * DAY,
  stability: 10,
  stabilityFast: 10,
  difficulty: 5,
  reps: 3,
  lapses: 0,
  scheduledDays: 10,
  learningStep: 0,
};

async function insertDueCards({ t }: Test, count: number) {
  return t.run(async (ctx) => {
    const { tags: _tags, ...fields } = basicFact;
    const factId = await ctx.db.insert("facts", { userId: USER, ...fields });
    const ids: Id<"cards">[] = [];
    for (let i = 0; i < count; i++) {
      ids.push(
        await ctx.db.insert("cards", {
          userId: USER,
          factId,
          direction: "frontToBack",
          paused: false,
          schedule: { ...reviewSchedule, dueAt: NOW - DAY + i },
        })
      );
    }
    return ids;
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("cards.grade", () => {
  it("sets the next Due time and saves the Review", async () => {
    const test = setup();
    const card = await createCard(test);

    const { dueAt } = await test.user.mutation(api.cards.grade, {
      id: card._id,
      grade: "good",
    });

    const reviews = await test.t.run((ctx) => ctx.db.query("reviews").collect());
    expect(reviews).toMatchObject([
      {
        userId: USER,
        cardId: card._id,
        grade: "good",
        stateBefore: ScheduleState.New,
      },
    ]);
    const { reviewedAt } = reviews[0];
    expect(dueAt).toBeGreaterThan(reviewedAt);
    const saved = await test.t.run((ctx) => ctx.db.get(card._id));
    expect(saved?.schedule).toMatchObject({
      dueAt,
      lastReviewAt: reviewedAt,
      reps: 1,
    });
  });

  it("makes a Card Due sooner after Again than after Easy", async () => {
    const test = setup();
    const again = await createCard(test);
    const easy = await createCard(test);

    const afterAgain = await test.user.mutation(api.cards.grade, {
      id: again._id,
      grade: "again",
    });
    const afterEasy = await test.user.mutation(api.cards.grade, {
      id: easy._id,
      grade: "easy",
    });

    const [againReview] = await test.t.run((ctx) =>
      ctx.db.query("reviews").collect()
    );
    expect(afterAgain.dueAt).toBe(againReview.reviewedAt + MINUTE);
    expect(afterEasy.dueAt).toBeGreaterThan(NOW + DAY);
  });

  it("refuses a Paused Card", async () => {
    const test = setup();
    const card = await createCard(test);
    await test.user.mutation(api.cards.pause, { id: card._id });

    await expect(
      test.user.mutation(api.cards.grade, { id: card._id, grade: "good" })
    ).rejects.toThrow(ErrorMessage.CardPaused);
  });

  it("refuses a Card of another user", async () => {
    const test = setup();
    const card = await createCard(test);

    await expect(
      test.otherUser.mutation(api.cards.grade, { id: card._id, grade: "good" })
    ).rejects.toThrow(ErrorMessage.CardNotFound);
  });
});

describe("cards.pause and cards.unpause", () => {
  it("takes the Card out of the queue and puts it back with its schedule", async () => {
    const test = setup();
    const [cardId] = await insertDueCards(test, 1);

    await test.user.mutation(api.cards.pause, { id: cardId });
    const paused = await test.user.query(api.cards.due, { dayStart: DAY_START });
    await test.user.mutation(api.cards.unpause, { id: cardId });
    const unpaused = await test.user.query(api.cards.due, { dayStart: DAY_START });

    expect(paused.dueCards).toEqual([]);
    expect(unpaused.dueCards.map((card) => card.cardId)).toEqual([cardId]);
    const card = await test.t.run((ctx) => ctx.db.get(cardId));
    expect(card?.schedule).toEqual(reviewSchedule);
  });

  it("refuses a Card of another user", async () => {
    const test = setup();
    const card = await createCard(test);

    await expect(
      test.otherUser.mutation(api.cards.pause, { id: card._id })
    ).rejects.toThrow(ErrorMessage.CardNotFound);
  });
});

describe("cards.reset", () => {
  it("makes the Card new and Due now, and keeps its Reviews", async () => {
    const test = setup();
    const card = await createCard(test);
    await test.user.mutation(api.cards.grade, { id: card._id, grade: "easy" });
    vi.setSystemTime(NOW + DAY);

    await test.user.mutation(api.cards.reset, { id: card._id });

    const saved = await test.t.run((ctx) => ctx.db.get(card._id));
    expect(saved?.schedule.dueAt).toBeGreaterThanOrEqual(NOW + DAY);
    expect(saved?.schedule.dueAt).toBeLessThan(NOW + DAY + MINUTE);
    expect(saved?.schedule).toMatchObject({
      state: ScheduleState.New,
      stability: 0,
      reps: 0,
    });
    const reviews = await test.t.run((ctx) => ctx.db.query("reviews").collect());
    expect(reviews).toHaveLength(1);
  });
});

describe("cards.due", () => {
  it("shows the Fact Tags in order, and no Tags for a Fact that has no Tag links", async () => {
    const test = setup();
    await createCard(test, { ...basicFact, tags: ["second", "first"] });
    await insertDueCards(test, 1);

    const { newCards, dueCards } = await test.user.query(api.cards.due, {
      dayStart: DAY_START,
    });

    expect(newCards.map((card) => card.tags)).toEqual([["second", "first"]]);
    expect(dueCards.map((card) => card.tags)).toEqual([[]]);
  });

  it("returns the prompt and the answer for each direction", async () => {
    const test = setup();
    await createCard(test, { ...basicFact, type: FactType.BasicReverse });

    const { newCards } = await test.user.query(api.cards.due, {
      dayStart: DAY_START,
    });

    expect(
      newCards.map(({ direction, prompt, answer }) => ({ direction, prompt, answer }))
    ).toEqual(
      expect.arrayContaining([
        { direction: "frontToBack", prompt: "Front", answer: "Back" },
        { direction: "backToFront", prompt: "Back", answer: "Front" },
      ])
    );
  });

  it(`gives at most ${NEW_CARDS_PER_DAY} new Cards a day`, async () => {
    const test = setup();
    const cards = [];
    for (let i = 0; i < NEW_CARDS_PER_DAY + 5; i++) cards.push(await createCard(test));

    const before = await test.user.query(api.cards.due, { dayStart: DAY_START });
    for (const card of cards.slice(0, 5)) {
      await test.user.mutation(api.cards.grade, { id: card._id, grade: "easy" });
    }
    const after = await test.user.query(api.cards.due, { dayStart: DAY_START });
    vi.setSystemTime(NOW + DAY);
    const nextDay = await test.user.query(api.cards.due, {
      dayStart: DAY_START + DAY,
    });

    expect(before.newCards).toHaveLength(NEW_CARDS_PER_DAY);
    expect(after.newCards).toHaveLength(NEW_CARDS_PER_DAY - 5);
    expect(nextDay.newCards).toHaveLength(NEW_CARDS_PER_DAY);
  });

  it(`gives at most ${DUE_CARDS_PER_DAY} Due Cards a day`, async () => {
    const test = setup();
    const cardIds = await insertDueCards(test, DUE_CARDS_PER_DAY + 20);

    const before = await test.user.query(api.cards.due, { dayStart: DAY_START });
    for (const id of cardIds.slice(0, 10)) {
      await test.user.mutation(api.cards.grade, { id, grade: "good" });
    }
    const after = await test.user.query(api.cards.due, { dayStart: DAY_START });

    expect(before.dueCards).toHaveLength(DUE_CARDS_PER_DAY);
    expect(before.dueCards.map((card) => card.cardId)).toEqual(
      cardIds.slice(0, DUE_CARDS_PER_DAY)
    );
    expect(after.dueCards).toHaveLength(DUE_CARDS_PER_DAY - 10);
  });

  it("keeps a new Card that the user graded today in the queue while it is Due", async () => {
    const test = setup();
    const cards = [];
    for (let i = 0; i < NEW_CARDS_PER_DAY; i++) cards.push(await createCard(test));
    await insertDueCards(test, DUE_CARDS_PER_DAY);
    await test.user.mutation(api.cards.grade, { id: cards[0]._id, grade: "again" });
    vi.setSystemTime(NOW + 2 * MINUTE);

    const { newCards, dueCards } = await test.user.query(api.cards.due, {
      dayStart: DAY_START,
    });

    expect(newCards).toHaveLength(NEW_CARDS_PER_DAY - 1);
    expect(dueCards).toHaveLength(DUE_CARDS_PER_DAY + 1);
    expect(dueCards[dueCards.length - 1].cardId).toBe(cards[0]._id);
  });

  it("does not return the Cards of another user", async () => {
    const test = setup();
    await createCard(test);
    await insertDueCards(test, 1);

    const queue = await test.otherUser.query(api.cards.due, {
      dayStart: DAY_START,
    });

    expect(queue).toEqual({ newCards: [], dueCards: [] });
  });

  it.each([
    ["in the future", NOW + 1],
    ["more than 25 hours ago", NOW - 26 * 60 * MINUTE],
  ])("refuses a day start %s", async (_name, dayStart) => {
    const test = setup();

    await expect(
      test.user.query(api.cards.due, { dayStart })
    ).rejects.toThrow(ErrorMessage.InvalidDayStart);
  });
});
