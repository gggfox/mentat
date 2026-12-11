// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { FactType } from "./review/fact";
import { Grade, ScheduleState } from "./review/validators";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 6, 12);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

async function setup() {
  const t = convexTest(schema, modules);
  const user = t.withIdentity({ subject: "user" });
  const factId = await user.mutation(api.facts.create, {
    type: FactType.Basic,
    front: "Front",
    back: "Back",
    tags: ["tag"],
  });
  const cardId = await t.run(async (ctx) => {
    const card = await ctx.db
      .query("cards")
      .withIndex("by_factId", (q) => q.eq("factId", factId))
      .first();
    return card!._id;
  });
  return { t, user, cardId };
}

describe("reviews.streak", () => {
  it("is 0 before the first Review", async () => {
    const { user } = await setup();
    expect(await user.query(api.reviews.streak, { tzOffsetMinutes: 0 })).toBe(0);
  });

  it("counts a Review of today", async () => {
    const { user, cardId } = await setup();
    await user.mutation(api.cards.grade, { id: cardId, grade: Grade.Good });
    expect(await user.query(api.reviews.streak, { tzOffsetMinutes: 0 })).toBe(1);
  });

  it("counts days in a row and stops at a gap", async () => {
    const { t, user, cardId } = await setup();
    await t.run(async (ctx) => {
      for (const days of [0, 1, 2, 4]) {
        await ctx.db.insert("reviews", {
          userId: "user",
          cardId,
          grade: Grade.Good,
          reviewedAt: NOW - days * DAY,
          stateBefore: ScheduleState.New,
        });
      }
    });
    expect(await user.query(api.reviews.streak, { tzOffsetMinutes: 0 })).toBe(3);
  });

  it("does not count Reviews of another user", async () => {
    const { t, cardId } = await setup();
    await t.run((ctx) =>
      ctx.db.insert("reviews", {
        userId: "other",
        cardId,
        grade: Grade.Good,
        reviewedAt: NOW,
        stateBefore: ScheduleState.New,
      }),
    );
    const user = t.withIdentity({ subject: "user" });
    expect(await user.query(api.reviews.streak, { tzOffsetMinutes: 0 })).toBe(0);
  });
});

describe("review flow", () => {
  it("moves the next due time after a grade and takes the Card out of the queue", async () => {
    const { user, cardId } = await setup();
    const dayStart = Date.UTC(2026, 11, 6);
    const before = await user.query(api.cards.due, { dayStart });
    expect(before.newCards).toHaveLength(1);
    const { dueAt } = await user.mutation(api.cards.grade, {
      id: cardId,
      grade: Grade.Easy,
    });
    expect(dueAt).toBeGreaterThan(NOW);
    const after = await user.query(api.cards.due, { dayStart });
    expect(after.newCards).toHaveLength(0);
    expect(after.dueCards).toHaveLength(0);
  });
});
