// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { FactType } from "../convex/review/fact";
import schema from "../convex/schema";
import { parseFactFile, serializeFactFile } from "../src/lib/factFile";

const modules = import.meta.glob("../convex/**/*.ts");

const NOW = Date.UTC(2026, 11, 11, 12);

function snapshot(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => ({
    facts: await ctx.db.query("facts").collect(),
    cards: await ctx.db.query("cards").collect(),
    factTags: await ctx.db.query("factTags").collect(),
    tags: await ctx.db.query("tags").collect(),
  }));
}

async function exportText(user: ReturnType<ReturnType<typeof convexTest>["withIdentity"]>, withSchedule: boolean) {
  const exported = await user.query(api.factFiles.exportFacts, { withSchedule });
  return serializeFactFile(exported.facts);
}

function readFile(text: string) {
  const parsed = parseFactFile(text);
  if (!parsed.ok) throw new Error(parsed.error);
  expect(parsed.invalid).toEqual([]);
  return parsed.facts;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("round trip", () => {
  it.each([false, true])("export then import changes nothing (schedule: %s)", async (withSchedule) => {
    const t = convexTest(schema, modules);
    const user = t.withIdentity({ subject: "user" });
    await user.mutation(api.facts.create, {
      type: FactType.Basic,
      front: "Line one\nLine two: with colon",
      back: "123",
      tags: ["a", "b"],
    });
    await user.mutation(api.facts.create, { type: FactType.BasicReverse, front: "Front", back: "Back", tags: ["a"] });
    await user.mutation(api.facts.create, {
      type: FactType.MultipleChoice,
      front: "Pick",
      choices: ["x", "yes", "null"],
      answerIndex: 2,
      explanation: "Because",
      tags: ["c"],
    });
    const [card] = await t.run((ctx) => ctx.db.query("cards").collect());
    await user.mutation(api.cards.grade, { id: card!._id, grade: "good" });
    const before = await snapshot(t);

    const facts = readFile(await exportText(user, withSchedule));
    const statuses = await user.query(api.factFiles.previewImport, { facts });
    const counts = await user.mutation(api.factFiles.importFacts, { facts });

    expect(facts).toHaveLength(3);
    expect(statuses.every((item) => item.status === "unchanged")).toBe(true);
    expect(counts).toEqual({ created: 0, updated: 0, unchanged: 3 });
    expect(await snapshot(t)).toEqual(before);
    expect(readFile(await exportText(user, withSchedule))).toEqual(facts);
  });

  it("imports the file into an empty account and exports the same file", async () => {
    const t = convexTest(schema, modules);
    const user = t.withIdentity({ subject: "user" });
    await user.mutation(api.facts.create, { type: FactType.Basic, front: "Q", back: "A", tags: ["x"] });
    const text = await exportText(user, true);

    const other = t.withIdentity({ subject: "other" });
    await other.mutation(api.factFiles.importFacts, { facts: readFile(text) });

    const twice = await other.mutation(api.factFiles.importFacts, { facts: readFile(text) });
    expect(twice).toEqual({ created: 0, updated: 0, unchanged: 1 });
    expect(readFile(await exportText(other, true))).toEqual(readFile(text));
  });
});
