// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { FactFileError } from "./factFiles";
import { DocumentStatus } from "./library/document";
import { FactType } from "./review/fact";
import { IMPORT_BATCH_SIZE, MAX_FILE_FACTS, type FileFact } from "./review/factFile";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const NOW = Date.UTC(2026, 11, 11, 12);

function setup() {
  const t = convexTest(schema, modules);
  return { t, user: t.withIdentity({ subject: "user" }), other: t.withIdentity({ subject: "other" }) };
}

const basic: FileFact = {
  id: "fsrs",
  type: FactType.Basic,
  tags: ["learning"],
  front: "What is FSRS?",
  back: "A scheduler",
};

const choice: FileFact = {
  id: "mc",
  type: FactType.MultipleChoice,
  tags: ["sql", "indexes"],
  front: "Pick one",
  choices: ["a", "b", "c"],
  answerIndex: 1,
  explanation: "Because b",
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("factFiles.importFacts", () => {
  it("makes new Facts with Cards and Tags", async () => {
    const { t, user } = setup();

    const counts = await user.mutation(api.factFiles.importFacts, { facts: [basic, choice] });

    expect(counts).toEqual({ created: 2, updated: 0, unchanged: 0 });
    const facts = await t.run((ctx) => ctx.db.query("facts").collect());
    expect(facts.map((fact) => fact.importId).sort()).toEqual(["fsrs", "mc"]);
    expect(await t.run((ctx) => ctx.db.query("cards").collect())).toHaveLength(2);
  });

  it("updates a Fact with the same id and does not duplicate it", async () => {
    const { t, user } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic] });
    const [before] = await t.run((ctx) => ctx.db.query("facts").collect());
    const [cardBefore] = await t.run((ctx) => ctx.db.query("cards").collect());

    const counts = await user.mutation(api.factFiles.importFacts, {
      facts: [{ ...basic, back: "A better scheduler", tags: ["learning", "memory"] }],
    });

    expect(counts).toEqual({ created: 0, updated: 1, unchanged: 0 });
    const facts = await t.run((ctx) => ctx.db.query("facts").collect());
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ _id: before?._id, back: "A better scheduler", importId: "fsrs" });
    const cards = await t.run((ctx) => ctx.db.query("cards").collect());
    expect(cards.map((card) => card._id)).toEqual([cardBefore?._id]);
  });

  it("does not write when nothing changed", async () => {
    const { user } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic, choice] });

    const counts = await user.mutation(api.factFiles.importFacts, { facts: [basic, choice] });

    expect(counts).toEqual({ created: 0, updated: 0, unchanged: 2 });
  });

  it("keeps the id after a normal edit of the Fact", async () => {
    const { t, user } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic] });
    const [fact] = await t.run((ctx) => ctx.db.query("facts").collect());

    await user.mutation(api.facts.update, {
      id: fact!._id,
      type: FactType.Basic,
      front: "New",
      back: "New",
      tags: ["x"],
    });

    const [after] = await t.run((ctx) => ctx.db.query("facts").collect());
    expect(after?.importId).toBe("fsrs");
  });

  it("keeps the Document link and the Quote when the file updates a Fact", async () => {
    const { t, user } = setup();
    const documentId = await t.run((ctx) =>
      ctx.db.insert("documents", {
        userId: "user",
        url: "https://example.com",
        cleanUrl: "https://example.com",
        kind: "webPage",
        status: DocumentStatus.Ready,
      }),
    );
    const id = await user.mutation(api.facts.create, {
      type: FactType.Basic,
      front: "Q",
      back: "A",
      tags: ["x"],
      documentId,
      quote: "a quote",
    });

    const counts = await user.mutation(api.factFiles.importFacts, {
      facts: [{ id, type: FactType.Basic, tags: ["x"], front: "Q", back: "B" }],
    });

    expect(counts.updated).toBe(1);
    const facts = await t.run((ctx) => ctx.db.query("facts").collect());
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ documentId, quote: "a quote", back: "B" });
  });

  it("sets the schedule of a Card from the file", async () => {
    const { t, user } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic] });
    const [card] = await t.run((ctx) => ctx.db.query("cards").collect());
    const schedule = {
      ...card!.schedule,
      state: 2 as const,
      scheduleStatus: "review" as const,
      reps: 4,
      dueAt: NOW + 5000,
    };

    const counts = await user.mutation(api.factFiles.importFacts, {
      facts: [{ ...basic, schedule: { frontToBack: schedule } }],
    });

    expect(counts.updated).toBe(1);
    const [after] = await t.run((ctx) => ctx.db.query("cards").collect());
    expect(after?.schedule).toMatchObject({ reps: 4, state: 2, dueAt: NOW + 5000 });
  });

  it("refuses a batch over the batch limit", async () => {
    const { user } = setup();
    const facts = Array.from({ length: IMPORT_BATCH_SIZE + 1 }, (_, i) => ({ ...basic, id: `f${i}` }));

    await expect(user.mutation(api.factFiles.importFacts, { facts })).rejects.toThrow(FactFileError.TooManyInBatch);
  });

  it("refuses a Fact that breaks a Fact rule and writes nothing", async () => {
    const { t, user } = setup();

    await expect(
      user.mutation(api.factFiles.importFacts, { facts: [basic, { ...choice, answerIndex: 9 }] }),
    ).rejects.toThrow();

    expect(await t.run((ctx) => ctx.db.query("facts").collect())).toHaveLength(0);
  });

  it("refuses a bad id", async () => {
    const { user } = setup();

    for (const id of ["x".repeat(101), "has space", ""]) {
      await expect(user.mutation(api.factFiles.importFacts, { facts: [{ ...basic, id }] })).rejects.toThrow(
        FactFileError.BadId,
      );
      await expect(user.query(api.factFiles.previewImport, { facts: [{ ...basic, id }] })).rejects.toThrow(
        FactFileError.BadId,
      );
    }
  });

  it("does not touch the Facts of another user", async () => {
    const { t, user, other } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic] });

    const counts = await other.mutation(api.factFiles.importFacts, { facts: [{ ...basic, back: "Other" }] });

    expect(counts.created).toBe(1);
    expect(await t.run((ctx) => ctx.db.query("facts").collect())).toHaveLength(2);
  });
});

describe("factFiles.previewImport", () => {
  it("counts new, changed and unchanged Facts without a write", async () => {
    const { t, user } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic, choice] });

    const statuses = await user.query(api.factFiles.previewImport, {
      facts: [{ ...basic, back: "Changed" }, choice, { ...basic, id: "fresh" }],
    });

    expect(statuses).toEqual([
      { id: "fsrs", status: "changed" },
      { id: "mc", status: "unchanged" },
      { id: "fresh", status: "new" },
    ]);
    expect(await t.run((ctx) => ctx.db.query("facts").collect())).toHaveLength(2);
  });

  it("refuses more than 500 Facts", async () => {
    const { user } = setup();
    const facts = Array.from({ length: MAX_FILE_FACTS + 1 }, (_, i) => ({ ...basic, id: `f${i}` }));

    await expect(user.query(api.factFiles.previewImport, { facts })).rejects.toThrow(FactFileError.TooManyFacts);
  });
});

describe("factFiles.exportFacts", () => {
  it("exports the Facts of one Tag only", async () => {
    const { user } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic, choice] });

    const all = await user.query(api.factFiles.exportFacts, { withSchedule: false });
    const sql = await user.query(api.factFiles.exportFacts, { tag: "SQL", withSchedule: false });
    const none = await user.query(api.factFiles.exportFacts, { tag: "missing", withSchedule: false });

    expect(all.facts.map((fact) => fact.id).sort()).toEqual(["fsrs", "mc"]);
    expect(sql.facts).toEqual([choice]);
    expect(none.facts).toEqual([]);
  });

  it("uses the Convex id for a Fact that has no import id", async () => {
    const { user } = setup();
    const id = await user.mutation(api.facts.create, { type: FactType.Basic, front: "Q", back: "A", tags: ["x"] });

    const exported = await user.query(api.factFiles.exportFacts, { withSchedule: false });

    expect(exported.facts.map((fact) => fact.id)).toEqual([id]);
  });

  it("adds the schedule of each Card only when asked", async () => {
    const { user } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [{ ...basic, type: FactType.BasicReverse }] });

    const without = await user.query(api.factFiles.exportFacts, { withSchedule: false });
    const withSchedule = await user.query(api.factFiles.exportFacts, { withSchedule: true });

    expect(without.facts[0]?.schedule).toBeUndefined();
    expect(Object.keys(withSchedule.facts[0]?.schedule ?? {}).sort()).toEqual(["backToFront", "frontToBack"]);
  });

  it("does not export the Facts of another user", async () => {
    const { user, other } = setup();
    await user.mutation(api.factFiles.importFacts, { facts: [basic] });

    const exported = await other.query(api.factFiles.exportFacts, { withSchedule: false });

    expect(exported.facts).toEqual([]);
  });
});
