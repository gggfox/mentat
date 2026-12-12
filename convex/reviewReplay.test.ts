// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ReplayError, ReplayStatus } from "./reviewReplay";
import { MAX_REPLAY_REVIEWS } from "./review/replayLimits";
import { FactType } from "./review/fact";
import { gradeSchedule } from "./review/schedule";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const NOW = Date.UTC(2026, 11, 6, 12);
const MINUTE = 60 * 1000;

function setup() {
  const t = convexTest(schema, modules);
  return { t, user: t.withIdentity({ subject: "user" }), other: t.withIdentity({ subject: "other" }) };
}

type Test = ReturnType<typeof setup>;

async function createCard({ t, user }: Test): Promise<Id<"cards">> {
  const factId = await user.mutation(api.facts.create, { type: FactType.Basic, front: "F", back: "B", tags: ["t"] });
  const cards = await t.run((ctx) =>
    ctx.db
      .query("cards")
      .withIndex("by_factId", (q) => q.eq("factId", factId))
      .collect(),
  );
  const card = cards[0];
  if (!card) throw new Error("no Card");
  return card._id;
}

function fail(): never {
  throw new Error("no Card");
}

const getCard = ({ t }: Test, id: Id<"cards">) => t.run((ctx) => ctx.db.get(id));
const getReviews = ({ t }: Test, id: Id<"cards">) =>
  t.run((ctx) =>
    ctx.db
      .query("reviews")
      .withIndex("by_cardId", (q) => q.eq("cardId", id))
      .collect(),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("reviewReplay.replay", () => {
  it("applies the Reviews in time order, whatever the order of the input", async () => {
    const test = setup();
    const id = await createCard(test);
    const first = await gradeSchedule((await getCard(test, id))?.schedule ?? fail(), id, "good", NOW - 20 * MINUTE);
    const expected = await gradeSchedule(first, id, "again", NOW - 5 * MINUTE);

    const statuses = await test.user.mutation(api.reviewReplay.replay, {
      reviews: [
        { cardId: id, grade: "again", reviewedAt: NOW - 5 * MINUTE },
        { cardId: id, grade: "good", reviewedAt: NOW - 20 * MINUTE },
      ],
    });

    expect(statuses).toEqual([ReplayStatus.Applied, ReplayStatus.Applied]);
    expect((await getCard(test, id))?.schedule).toEqual(expected);
    const reviews = await getReviews(test, id);
    expect(reviews.map((review) => review.reviewedAt).sort()).toEqual([NOW - 20 * MINUTE, NOW - 5 * MINUTE]);
  });

  it("changes nothing when the same Reviews are sent twice", async () => {
    const test = setup();
    const id = await createCard(test);
    const reviews = [{ cardId: id, grade: "good" as const, reviewedAt: NOW - MINUTE }];
    await test.user.mutation(api.reviewReplay.replay, { reviews });
    const after = await getCard(test, id);

    const statuses = await test.user.mutation(api.reviewReplay.replay, { reviews });

    expect(statuses).toEqual([ReplayStatus.Duplicate]);
    expect(await getCard(test, id)).toEqual(after);
    expect(await getReviews(test, id)).toHaveLength(1);
  });

  it("saves a Review from a second device without changing the schedule when it is older", async () => {
    const test = setup();
    const id = await createCard(test);
    await test.user.mutation(api.cards.grade, { id, grade: "good" });
    const after = await getCard(test, id);

    const statuses = await test.user.mutation(api.reviewReplay.replay, {
      reviews: [{ cardId: id, grade: "again", reviewedAt: NOW - 30 * MINUTE }],
    });

    expect(statuses).toEqual([ReplayStatus.Stale]);
    expect(await getCard(test, id)).toEqual(after);
    expect(await getReviews(test, id)).toHaveLength(2);
  });

  it("saves a Review without a second schedule change when the server saved the grade first", async () => {
    const test = setup();
    const id = await createCard(test);
    await test.user.mutation(api.cards.grade, { id, grade: "good" });
    const after = await getCard(test, id);

    const statuses = await test.user.mutation(api.reviewReplay.replay, {
      reviews: [{ cardId: id, grade: "good", reviewedAt: NOW - 8000 }],
    });

    expect(statuses).toEqual([ReplayStatus.Stale]);
    expect(await getCard(test, id)).toEqual(after);
  });

  it("skips Cards of another user, Paused Cards, missing Cards and times in the future", async () => {
    const test = setup();
    const own = await createCard(test);
    const paused = await createCard(test);
    await test.user.mutation(api.cards.pause, { id: paused });
    const foreign = await createCard({ ...test, user: test.other });
    const gone = await createCard(test);
    await test.t.run((ctx) => ctx.db.delete(gone));

    const statuses = await test.user.mutation(api.reviewReplay.replay, {
      reviews: [
        { cardId: foreign, grade: "good", reviewedAt: NOW - MINUTE },
        { cardId: paused, grade: "good", reviewedAt: NOW - MINUTE },
        { cardId: gone, grade: "good", reviewedAt: NOW - MINUTE },
        { cardId: own, grade: "good", reviewedAt: NOW + 10 * MINUTE },
      ],
    });

    expect(statuses).toEqual([ReplayStatus.Skipped, ReplayStatus.Skipped, ReplayStatus.Skipped, ReplayStatus.Skipped]);
    expect(await getReviews(test, own)).toEqual([]);
  });

  it("refuses more Reviews than the limit and a user who is not signed in", async () => {
    const test = setup();
    const id = await createCard(test);
    const review = { cardId: id, grade: "good" as const, reviewedAt: NOW - MINUTE };

    await expect(
      test.user.mutation(api.reviewReplay.replay, { reviews: Array(MAX_REPLAY_REVIEWS + 1).fill(review) }),
    ).rejects.toThrow(ReplayError.TooManyReviews);
    await expect(test.t.mutation(api.reviewReplay.replay, { reviews: [review] })).rejects.toThrow();
  });
});
