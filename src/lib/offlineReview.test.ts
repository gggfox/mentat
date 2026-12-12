import { describe, expect, it } from "vitest";
import type { Id } from "../../convex/_generated/dataModel";
import {
  addPending,
  FLUSH_BATCH_SIZE,
  flushPending,
  loadCache,
  loadPending,
  MAX_PENDING_REVIEWS,
  saveCache,
  savePending,
  withoutPending,
  type PendingReview,
  type ReviewStore,
} from "./offlineReview";
import type { QueueCard, ReviewQueue } from "./review";

function memoryStore(): ReviewStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const isCardId = (value: string): value is Id<"cards"> => value.length > 0;
const isFactId = (value: string): value is Id<"facts"> => value.length > 0;

function cardId(name: string): Id<"cards"> {
  if (!isCardId(name)) throw new Error("bad id");
  return name;
}

function review(name: string, reviewedAt = 1): PendingReview {
  return { cardId: cardId(name), grade: "good", reviewedAt };
}

function queueCard(name: string): QueueCard {
  const factId = `fact-${name}`;
  if (!isFactId(factId)) throw new Error("bad id");
  return { cardId: cardId(name), factId, prompt: "P", answer: "A", tags: ["t"] };
}

describe("pending Reviews", () => {
  it("keeps the Reviews of one user apart and survives a reload", () => {
    const store = memoryStore();
    savePending(store, "a", [review("c1")]);

    expect(loadPending(store, "a")).toEqual([review("c1")]);
    expect(loadPending(store, "b")).toEqual([]);
  });

  it("returns an empty list for text that is not valid", () => {
    const store = memoryStore();
    store.setItem("mentat.review.pending.a", "not json");
    expect(loadPending(store, "a")).toEqual([]);
    store.setItem("mentat.review.pending.a", JSON.stringify([{ cardId: 1 }]));
    expect(loadPending(store, "a")).toEqual([]);
  });

  it("refuses a Review when the list is full", () => {
    const full = Array.from({ length: MAX_PENDING_REVIEWS }, (_, i) => review(`c${i}`));

    expect(addPending(full, review("extra"))).toBeNull();
    expect(addPending(full.slice(1), review("extra"))).toHaveLength(MAX_PENDING_REVIEWS);
  });

  it("hides the Cards that the user graded", () => {
    const queue: ReviewQueue = { newCards: [queueCard("n1")], dueCards: [queueCard("d1"), queueCard("d2")] };

    const result = withoutPending(queue, [review("d1"), review("n1")]);

    expect(result.newCards).toEqual([]);
    expect(result.dueCards.map((card) => card.cardId)).toEqual(["d2"]);
  });
});

describe("queue cache", () => {
  it("saves and loads the queue", () => {
    const store = memoryStore();
    const queue: ReviewQueue = { newCards: [queueCard("n1")], dueCards: [] };

    saveCache(store, "a", { queue });

    expect(loadCache(store, "a")).toEqual({ queue });
    expect(loadCache(store, "b")).toBeNull();
  });
});

describe("flushPending", () => {
  const many = Array.from({ length: FLUSH_BATCH_SIZE * 2 + 5 }, (_, i) => review(`c${i}`, i));

  it("sends the Reviews in batches in the order that the user graded them", async () => {
    const sizes: number[] = [];
    const sent: PendingReview[] = [];

    const rest = await flushPending(many, async (batch) => {
      sizes.push(batch.length);
      sent.push(...batch);
    });

    expect(rest).toEqual([]);
    expect(sizes).toEqual([FLUSH_BATCH_SIZE, FLUSH_BATCH_SIZE, 5]);
    expect(sent).toEqual(many);
  });

  it("keeps the Reviews that did not reach the server", async () => {
    let calls = 0;

    const rest = await flushPending(many, async () => {
      calls += 1;
      if (calls === 2) throw new Error("offline");
    });

    expect(rest).toEqual(many.slice(FLUSH_BATCH_SIZE));
  });
});
