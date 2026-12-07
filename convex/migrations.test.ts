// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { cleanLegacyTagNames, MOVE_FACT_TAGS_BATCH } from "./migrations";
import { FactType } from "./review/fact";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "user";
const OTHER_USER = "other-user";

function setup() {
  return convexTest(schema, modules);
}

type Test = ReturnType<typeof setup>;

function insertLegacyFact(t: Test, tags: string[], userId = USER) {
  return t.run((ctx) =>
    ctx.db.insert("facts", { userId, type: FactType.Basic, front: "F", back: "B", tags })
  );
}

function factTagNames(t: Test, factId: Id<"facts">) {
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

async function runMigration(t: Test) {
  await t.mutation(internal.migrations.moveFactTags, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("cleanLegacyTagNames", () => {
  it("removes empty and repeated names and keeps at most five names", () => {
    expect(cleanLegacyTagNames([" AI ", "", "ai", "a\nb", "1", "2", "3", "4"])).toEqual([
      "AI",
      "a b",
      "1",
      "2",
      "3",
    ]);
  });
});

describe("migrations.moveFactTags", () => {
  it("moves the Tag strings to Tag links in order and removes the strings", async () => {
    const t = setup();
    const factId = await insertLegacyFact(t, ["ml", "AI", "ai"]);
    const otherId = await insertLegacyFact(t, ["ml"], OTHER_USER);

    await runMigration(t);

    expect(await factTagNames(t, factId)).toEqual(["ml", "AI"]);
    expect(await factTagNames(t, otherId)).toEqual(["ml"]);
    const rows = await t.run(async (ctx) => ({
      facts: await ctx.db.query("facts").collect(),
      tags: await ctx.db.query("tags").collect(),
      links: await ctx.db.query("factTags").collect(),
    }));
    expect(rows.facts.map((fact) => fact.tags)).toEqual([undefined, undefined]);
    expect(rows.tags.map((tag) => [tag.userId, tag.key]).sort()).toEqual([
      [OTHER_USER, "ml"],
      [USER, "ai"],
      [USER, "ml"],
    ]);
    expect(rows.links.find((link) => link.factId === otherId)?.userId).toBe(OTHER_USER);
  });

  it("uses the Tags that the user has already", async () => {
    const t = setup();
    const user = t.withIdentity({ subject: USER });
    await user.mutation(api.facts.create, {
      type: FactType.Basic,
      front: "F",
      back: "B",
      tags: ["Learning"],
    });
    const factId = await insertLegacyFact(t, ["learning"]);

    await runMigration(t);

    expect(await factTagNames(t, factId)).toEqual(["Learning"]);
    expect(await t.run((ctx) => ctx.db.query("tags").collect())).toHaveLength(1);
  });

  it("changes nothing when it runs a second time", async () => {
    const t = setup();
    await insertLegacyFact(t, ["a", "b"]);
    await runMigration(t);
    const snapshot = () =>
      t.run(async (ctx) => ({
        facts: await ctx.db.query("facts").collect(),
        tags: await ctx.db.query("tags").collect(),
        links: await ctx.db.query("factTags").collect(),
      }));
    const before = await snapshot();

    await runMigration(t);

    expect(await snapshot()).toEqual(before);
  });

  it("keeps the Tag links of a Fact that has them already", async () => {
    const t = setup();
    const factId = await insertLegacyFact(t, ["old"]);
    const tagId = await t.run((ctx) =>
      ctx.db.insert("tags", { userId: USER, name: "new", key: "new" })
    );
    await t.run((ctx) =>
      ctx.db.insert("factTags", { userId: USER, factId, tagId, position: 0 })
    );

    await runMigration(t);

    expect(await factTagNames(t, factId)).toEqual(["new"]);
    expect((await t.run((ctx) => ctx.db.get(factId)))?.tags).toBeUndefined();
  });

  it("removes Tag strings that are all empty", async () => {
    const t = setup();
    const factId = await insertLegacyFact(t, [" "]);

    await runMigration(t);

    expect(await factTagNames(t, factId)).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(factId)))?.tags).toBeUndefined();
  });

  it("moves all Facts in more than one batch", async () => {
    const t = setup();
    for (let i = 0; i < MOVE_FACT_TAGS_BATCH + 5; i++) await insertLegacyFact(t, ["tag"]);

    await runMigration(t);

    const facts = await t.run((ctx) => ctx.db.query("facts").collect());
    expect(facts.filter((fact) => fact.tags !== undefined)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("factTags").collect())).toHaveLength(
      MOVE_FACT_TAGS_BATCH + 5
    );
  });
});
