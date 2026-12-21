// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage, Role } from "./lib";
import { ARCHIVE_LIMITS, ArchiveError, DAY_MS, type ArchivedBy } from "./review/archive";
import { FactType } from "./review/fact";
import { SourceError, SourceKind } from "./review/source";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "user";
const OTHER_USER = "other-user";
const NOW = Date.UTC(2026, 11, 20, 12);
const DAY_START = NOW - 60 * 60 * 1000;
const BY: ArchivedBy = { kind: "accessToken", id: "token-1", name: "Claude Code" };
const PAGE = { paginationOpts: { numItems: 50, cursor: null } };

const basicFact = {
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

type Setup = ReturnType<typeof setup>;

async function makeAdmin(t: Setup["t"], userId: string) {
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId, role: Role.Admin });
  });
}

async function archive(t: Setup["t"], factId: Id<"facts">, userId = USER) {
  await t.mutation(internal.factArchive.archiveForUser, { userId, id: factId, reason: "Wrong date", by: BY });
}

function countRows(t: Setup["t"]) {
  return t.run(async (ctx) => ({
    facts: (await ctx.db.query("facts").collect()).length,
    cards: (await ctx.db.query("cards").collect()).length,
    reviews: (await ctx.db.query("reviews").collect()).length,
    factTags: (await ctx.db.query("factTags").collect()).length,
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Fact Source", () => {
  it("saves a Source and shows it in the review queue", async () => {
    const { user } = setup();
    const source = { kind: SourceKind.Book, title: " AI Engineering ", location: "Ch. 6 Agents > Planning" };
    await user.mutation(api.facts.create, { ...basicFact, source });

    const queue = await user.query(api.cards.due, { dayStart: DAY_START });
    expect(queue.newCards[0]?.source).toEqual({ ...source, title: "AI Engineering" });
  });

  it("refuses a website Source without a link", async () => {
    const { user } = setup();
    await expect(
      user.mutation(api.facts.create, { ...basicFact, source: { kind: SourceKind.Website, title: "A blog" } }),
    ).rejects.toThrow(SourceError.UrlRequired);
  });

  it("refuses a link that is not http or https", async () => {
    const { user } = setup();
    await expect(
      user.mutation(api.facts.create, {
        ...basicFact,
        source: { kind: SourceKind.YouTube, title: "A talk", url: "javascript:alert(1)" },
      }),
    ).rejects.toThrow(SourceError.InvalidUrl);
  });

  it("changes and removes a Source with setSource", async () => {
    const { t, user, otherUser } = setup();
    const id = await user.mutation(api.facts.create, basicFact);
    const source = { kind: SourceKind.YouTube, title: "A talk", url: "https://youtu.be/x", location: "12:30" };

    await user.mutation(api.facts.setSource, { id, source });
    expect((await t.run((ctx) => ctx.db.get(id)))?.source).toEqual(source);

    await expect(otherUser.mutation(api.facts.setSource, { id })).rejects.toThrow(ErrorMessage.FactNotFound);

    await user.mutation(api.facts.setSource, { id });
    expect((await t.run((ctx) => ctx.db.get(id)))?.source).toBeUndefined();
  });

  it("keeps the Source when the MCP server changes other fields", async () => {
    const { t, user } = setup();
    const source = { kind: SourceKind.Other, title: "A talk" };
    const id = await user.mutation(api.facts.create, { ...basicFact, source });

    await t.mutation(internal.facts.updateForUser, { userId: USER, id, back: "New back" });

    expect((await t.run((ctx) => ctx.db.get(id)))?.source).toEqual(source);
  });
});

describe("Archive", () => {
  it("takes the Cards of an archived Fact out of the queue, search and export", async () => {
    const { t, user } = setup();
    const id = await user.mutation(api.facts.create, basicFact);
    await user.mutation(api.facts.create, { ...basicFact, front: "Kept" });

    await archive(t, id);

    const queue = await user.query(api.cards.due, { dayStart: DAY_START });
    expect(queue.newCards.map((card) => card.factId)).not.toContain(id);
    const due = await t.query(internal.cards.listDueForUser, { userId: USER, dayStart: DAY_START, limit: 10 });
    expect(due.map((card) => card.fact?.id)).not.toContain(id);
    const found = await t.query(internal.facts.searchForUser, { userId: USER, limit: 10 });
    expect(found.map((fact) => fact.front)).toEqual(["Kept"]);
    const byTag = await t.query(internal.facts.searchForUser, { userId: USER, tag: "learning", limit: 10 });
    expect(byTag.map((fact) => fact.front)).toEqual(["Kept"]);
    const exported = await user.query(api.factFiles.exportFacts, { withSchedule: false });
    expect(exported.facts.map((fact) => fact.front)).toEqual(["Kept"]);
  });

  it("needs a reason", async () => {
    const { t, user } = setup();
    const id = await user.mutation(api.facts.create, basicFact);
    await expect(
      t.mutation(internal.factArchive.archiveForUser, { userId: USER, id, reason: "  ", by: BY }),
    ).rejects.toThrow(ArchiveError.ReasonRequired);
  });

  it("lists the archive newest first with who archived and when it goes", async () => {
    const { t, user } = setup();
    const first = await user.mutation(api.facts.create, { ...basicFact, front: "First" });
    const second = await user.mutation(api.facts.create, { ...basicFact, front: "Second" });
    await archive(t, first);
    vi.setSystemTime(NOW + 1000);
    await archive(t, second);

    const { page } = await user.query(api.factArchive.list, PAGE);
    expect(page.map((row) => row.front)).toEqual(["Second", "First"]);
    const [, oldest] = page;
    expect(oldest).toMatchObject({ reason: "Wrong date", archivedBy: "Claude Code" });
    expect(oldest?.archivedAt).toBeGreaterThanOrEqual(NOW);
    expect((oldest?.removeAt ?? 0) - (oldest?.archivedAt ?? 0)).toBe(ARCHIVE_LIMITS.keepDays * DAY_MS);
    expect(await user.query(api.factArchive.count, {})).toEqual({ count: 2, more: false });
  });

  it("restores a Fact with its Cards, schedule and Reviews", async () => {
    const { t, user } = setup();
    const id = await user.mutation(api.facts.create, basicFact);
    const [card] = (await user.query(api.cards.due, { dayStart: DAY_START })).newCards;
    if (!card) throw new Error("No Card");
    await user.mutation(api.cards.grade, { id: card.cardId, grade: "good" });
    await user.mutation(api.cards.pause, { id: card.cardId });
    const before = await countRows(t);

    await archive(t, id);
    await user.mutation(api.factArchive.restore, { id });

    expect(await countRows(t)).toEqual(before);
    const fact = await t.run((ctx) => ctx.db.get(id));
    expect(fact?.archivedAt).toBeUndefined();
    const stored = await t.run((ctx) => ctx.db.get(card.cardId));
    expect(stored?.archived).toBeUndefined();
    expect(stored?.paused).toBe(true);
    expect(await user.query(api.factArchive.count, {})).toEqual({ count: 0, more: false });
  });

  it("lets an admin delete an archived Fact forever", async () => {
    const { t, user } = setup();
    await makeAdmin(t, USER);
    const id = await user.mutation(api.facts.create, basicFact);
    await expect(user.mutation(api.factArchive.deleteForever, { id })).rejects.toThrow(ErrorMessage.FactNotArchived);
    await archive(t, id);

    await user.mutation(api.factArchive.deleteForever, { id });

    expect(await countRows(t)).toEqual({ facts: 0, cards: 0, reviews: 0, factTags: 0 });
  });

  it("refuses Delete forever from a user who is not an admin", async () => {
    const { t, user } = setup();
    const id = await user.mutation(api.facts.create, basicFact);
    await archive(t, id);
    await expect(user.mutation(api.factArchive.deleteForever, { id })).rejects.toThrow(ErrorMessage.NotAuthorized);
  });

  it("keeps the archive of one user from another user", async () => {
    const { t, user, otherUser } = setup();
    await makeAdmin(t, OTHER_USER);
    const id = await user.mutation(api.facts.create, basicFact);
    await archive(t, id);

    expect((await otherUser.query(api.factArchive.list, PAGE)).page).toEqual([]);
    expect(await otherUser.query(api.factArchive.count, {})).toEqual({ count: 0, more: false });
    await expect(otherUser.mutation(api.factArchive.restore, { id })).rejects.toThrow(ErrorMessage.FactNotFound);
    await expect(otherUser.mutation(api.factArchive.deleteForever, { id })).rejects.toThrow(ErrorMessage.FactNotFound);
    await expect(archive(t, id, OTHER_USER)).rejects.toThrow(ErrorMessage.FactNotFound);
    expect((await countRows(t)).facts).toBe(1);
  });

  it("refuses an MCP change to an archived Fact", async () => {
    const { t, user } = setup();
    const id = await user.mutation(api.facts.create, basicFact);
    await archive(t, id);
    await expect(t.mutation(internal.facts.updateForUser, { userId: USER, id, back: "New" })).rejects.toThrow(
      ErrorMessage.FactArchived,
    );
  });

  it("keeps the app delete as a hard delete", async () => {
    const { t, user } = setup();
    const id = await user.mutation(api.facts.create, basicFact);
    await user.mutation(api.facts.remove, { id });
    expect(await countRows(t)).toEqual({ facts: 0, cards: 0, reviews: 0, factTags: 0 });
    expect(await user.query(api.factArchive.count, {})).toEqual({ count: 0, more: false });
  });
});

describe("factArchive.deleteExpired", () => {
  async function archiveMany(t: Setup["t"], count: number) {
    await t.run(async (ctx) => {
      for (let index = 0; index < count; index++) {
        const factId = await ctx.db.insert("facts", {
          userId: USER,
          type: FactType.Basic,
          front: `Fact ${index}`,
          back: "Back",
          archivedAt: NOW,
          archiveReason: "Old",
          archivedBy: BY,
        });
        await ctx.db.insert("cards", {
          userId: USER,
          factId,
          direction: "frontToBack",
          paused: false,
          archived: true,
          schedule: {
            state: 0,
            scheduleStatus: "new",
            dueAt: NOW,
            lastReviewAt: null,
            stability: 0,
            stabilityFast: 0,
            difficulty: 0,
            reps: 0,
            lapses: 0,
            scheduledDays: 0,
            learningStep: 0,
          },
        });
      }
    });
  }

  it("deletes only Facts that are in the Archive for more than 183 days", async () => {
    const { t, user } = setup();
    const active = await user.mutation(api.facts.create, basicFact);
    const recent = await user.mutation(api.facts.create, { ...basicFact, front: "Recent" });
    await archiveMany(t, 1);
    vi.setSystemTime(NOW + 100 * DAY_MS);
    await archive(t, recent);

    vi.setSystemTime(NOW + (ARCHIVE_LIMITS.keepDays + 1) * DAY_MS);
    await t.mutation(internal.factArchive.deleteExpired, { batch: 1 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const facts = await t.run((ctx) => ctx.db.query("facts").collect());
    expect(facts.map((fact) => fact._id).sort()).toEqual([active, recent].sort());
    expect((await countRows(t)).cards).toBe(2);
  });

  it("splits a Fact with many Reviews across batches", async () => {
    const { t } = setup();
    await archiveMany(t, 1);
    const reviewCount = ARCHIVE_LIMITS.deletedRowsPerBatch + 500;
    await t.run(async (ctx) => {
      const card = await ctx.db.query("cards").first();
      if (!card) throw new Error("No Card");
      for (let index = 0; index < reviewCount; index++) {
        await ctx.db.insert("reviews", {
          userId: USER,
          cardId: card._id,
          grade: "good",
          reviewedAt: NOW,
          stateBefore: 0,
        });
      }
    });
    vi.setSystemTime(NOW + (ARCHIVE_LIMITS.keepDays + 1) * DAY_MS);

    await t.mutation(internal.factArchive.deleteExpired, { batch: 1 });
    expect((await countRows(t)).reviews).toBe(500);
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(await countRows(t)).toEqual({ facts: 0, cards: 0, reviews: 0, factTags: 0 });
  });

  it("deletes in batches and stops at the batch limit", async () => {
    const { t } = setup();
    const { deleteBatchSize, deleteBatchesPerRun } = ARCHIVE_LIMITS;
    await archiveMany(t, deleteBatchSize * 2 + 5);
    vi.setSystemTime(NOW + (ARCHIVE_LIMITS.keepDays + 1) * DAY_MS);

    await t.mutation(internal.factArchive.deleteExpired, { batch: deleteBatchesPerRun - 1 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect((await countRows(t)).facts).toBe(5);
  });
});
