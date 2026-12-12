// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { MAX_CLOZE_CARDS } from "./review/cloze";
import { FactError, FactType } from "./review/fact";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const NOW = Date.UTC(2026, 11, 6, 12);

const clozeFact = {
  type: FactType.Cloze,
  front: "Attention divides by {{c1::sqrt of d_k}} before the {{c2::softmax}}.",
  tags: ["ml"],
};

function setup() {
  const t = convexTest(schema, modules);
  return { t, user: t.withIdentity({ subject: "user" }) };
}

function getCards(t: ReturnType<typeof setup>["t"], factId: Id<"facts">) {
  return t.run(async (ctx) => {
    const cards = await ctx.db
      .query("cards")
      .withIndex("by_factId", (q) => q.eq("factId", factId))
      .collect();
    return cards.sort((a, b) => (a.clozeIndex ?? 0) - (b.clozeIndex ?? 0));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Cloze Facts", () => {
  it("makes one Card for each hidden part", async () => {
    const { t, user } = setup();

    const factId = await user.mutation(api.facts.create, clozeFact);

    const cards = await getCards(t, factId);
    expect(cards.map((card) => card.clozeIndex)).toEqual([1, 2]);
  });

  it("makes one Card when a number is used twice", async () => {
    const { t, user } = setup();

    const factId = await user.mutation(api.facts.create, {
      ...clozeFact,
      front: "{{c1::A}} and {{c1::B}}",
    });

    expect(await getCards(t, factId)).toHaveLength(1);
  });

  it("refuses a Fact with no hidden part", async () => {
    const { user } = setup();

    await expect(user.mutation(api.facts.create, { ...clozeFact, front: "No hidden part" })).rejects.toThrow(
      FactError.NoClozeParts,
    );
  });

  it("refuses a Fact with too many hidden parts", async () => {
    const { user } = setup();
    const front = Array.from({ length: MAX_CLOZE_CARDS + 1 }, (_, i) => `{{c${i + 1}::x}}`).join(" ");

    await expect(user.mutation(api.facts.create, { ...clozeFact, front })).rejects.toThrow(FactError.TooManyClozeParts);
  });

  it("accepts an empty Back and refuses Choices", async () => {
    const { user } = setup();

    await user.mutation(api.facts.create, { ...clozeFact, back: "  " });

    await expect(user.mutation(api.facts.create, { ...clozeFact, choices: ["a", "b"] })).rejects.toThrow(
      FactError.ChoicesOnWrongType,
    );
  });

  it("adds a Card for a new hidden part and keeps the other schedules", async () => {
    const { t, user } = setup();
    const factId = await user.mutation(api.facts.create, clozeFact);
    const first = (await getCards(t, factId))[0];
    if (!first) throw new Error("no Card");
    await user.mutation(api.cards.grade, { id: first._id, grade: "good" });
    const [graded] = await getCards(t, factId);

    await user.mutation(api.facts.update, { id: factId, ...clozeFact, front: `${clozeFact.front} {{c3::new}}` });

    const cards = await getCards(t, factId);
    expect(cards.map((card) => card.clozeIndex)).toEqual([1, 2, 3]);
    expect(cards[0]).toEqual(graded);
  });

  it("deletes the Card and the Reviews of a removed hidden part", async () => {
    const { t, user } = setup();
    const factId = await user.mutation(api.facts.create, clozeFact);
    const [first, second] = await getCards(t, factId);
    if (!first || !second) throw new Error("no Card");
    await user.mutation(api.cards.grade, { id: second._id, grade: "good" });

    await user.mutation(api.facts.update, { id: factId, ...clozeFact, front: "Only {{c1::this}} stays" });

    expect(await getCards(t, factId)).toEqual([first]);
    const reviews = await t.run((ctx) => ctx.db.query("reviews").collect());
    expect(reviews).toEqual([]);
  });

  it("makes Basic Cards again when the type changes from Cloze", async () => {
    const { t, user } = setup();
    const factId = await user.mutation(api.facts.create, clozeFact);

    await user.mutation(api.facts.update, { id: factId, type: FactType.Basic, front: "Q", back: "A", tags: ["ml"] });

    const cards = await getCards(t, factId);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.clozeIndex).toBeUndefined();
  });

  it("puts the text of each hidden part in the review queue", async () => {
    const { user } = setup();
    await user.mutation(api.facts.create, { ...clozeFact, back: "Extra note" });

    const queue = await user.query(api.cards.due, { dayStart: NOW - 1000 });

    const prompts = queue.newCards.map((card) => card.prompt).sort();
    expect(prompts).toEqual([
      "Attention divides by **[...]** before the softmax.",
      "Attention divides by sqrt of d_k before the **[...]**.",
    ]);
    const second = queue.newCards.find((card) => card.prompt.endsWith("**[...]**."));
    expect(second?.answer).toBe("Attention divides by sqrt of d_k before the **softmax**.\n\nExtra note");
  });

  it("exports and imports a Cloze Fact without its schedule", async () => {
    const { t, user } = setup();
    const facts = [{ id: "cloze-1", ...clozeFact, back: "" }];

    await user.mutation(api.factFiles.importFacts, { facts });

    const exported = await user.query(api.factFiles.exportFacts, { withSchedule: true });
    expect(exported.facts[0]).toMatchObject({ id: "cloze-1", type: "cloze", front: clozeFact.front });
    const cards = await t.run((ctx) => ctx.db.query("cards").collect());
    expect(cards).toHaveLength(2);
  });
});
