// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage } from "./lib";
import { FactType } from "./review/fact";
import { LINK_QUEUE_LIMITS, LINK_STALE_MS, LinkQueueError, LinkStatus } from "./review/linkQueue";
import { SourceKind } from "./review/source";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "user";
const OTHER = "other-user";
const NOW = Date.UTC(2026, 11, 20, 12);
const VIDEO = "https://www.youtube.com/watch?v=dQw4w9WgXcQ&utm_source=x";
const PAGE = "https://example.com/post?utm_medium=y";

function setup() {
  const t = convexTest(schema, modules);
  return { t, user: t.withIdentity({ subject: USER }), other: t.withIdentity({ subject: OTHER }) };
}
type Setup = ReturnType<typeof setup>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

async function makeFact(t: Setup["t"], userId: string): Promise<Id<"facts">> {
  const source = { kind: SourceKind.Other, title: "Notes" };
  return t
    .withIdentity({ subject: userId })
    .mutation(api.facts.create, { type: FactType.Basic, front: "Front", back: "Back", tags: ["learning"], source });
}

async function startOne(t: Setup["t"], userId = USER) {
  const started = await t.mutation(internal.linkQueue.startForUser, { userId });
  if (!started) throw new Error("No queued link");
  return started;
}

describe("add", () => {
  it("sets the kind from the host and cleans the link", async () => {
    const { user } = setup();
    await user.mutation(api.linkQueue.add, { url: VIDEO, note: " only the sharding part " });
    await user.mutation(api.linkQueue.add, { url: PAGE });
    const items = await user.query(api.linkQueue.list, {});
    expect(items.map((i) => [i.kind, i.status, i.note])).toEqual([
      ["website", "queued", null],
      ["youtube", "queued", "only the sharding part"],
    ]);
  });

  it("refuses a link that is not http or https", async () => {
    const { user } = setup();
    await expect(user.mutation(api.linkQueue.add, { url: "ftp://x.com/a" })).rejects.toThrow(ErrorMessage.InvalidLink);
  });

  it("refuses a long link and a long note", async () => {
    const { user } = setup();
    const long = `https://example.com/${"a".repeat(LINK_QUEUE_LIMITS.urlLength)}`;
    await expect(user.mutation(api.linkQueue.add, { url: long })).rejects.toThrow(LinkQueueError.UrlTooLong);
    await expect(
      user.mutation(api.linkQueue.add, { url: PAGE, note: "n".repeat(LINK_QUEUE_LIMITS.noteLength + 1) }),
    ).rejects.toThrow(LinkQueueError.NoteTooLong);
  });

  it("returns the old item for an open duplicate and adds nothing", async () => {
    const { user } = setup();
    const first = await user.mutation(api.linkQueue.add, { url: PAGE });
    const second = await user.mutation(api.linkQueue.add, { url: "https://example.com/post/#top" });
    expect(second).toEqual({ id: first.id, duplicate: true });
    expect(await user.query(api.linkQueue.list, {})).toHaveLength(1);
  });

  it("accepts the same link after the first item is done", async () => {
    const { t, user } = setup();
    await user.mutation(api.linkQueue.add, { url: PAGE });
    const started = await startOne(t);
    await t.mutation(internal.linkQueue.finishForUser, { userId: USER, id: started.id, factIds: [] });
    const again = await user.mutation(api.linkQueue.add, { url: PAGE });
    expect(again.duplicate).toBe(false);
  });

  it("refuses the 201st open item", async () => {
    const { t, user } = setup();
    await t.run(async (ctx) => {
      for (let i = 0; i < LINK_QUEUE_LIMITS.openItems; i++) {
        const url = `https://example.com/${i}`;
        const status = i % 2 ? LinkStatus.Queued : LinkStatus.InProgress;
        await ctx.db.insert("linkQueue", { userId: USER, url, cleanUrl: url, kind: "website", status });
      }
    });
    await expect(user.mutation(api.linkQueue.add, { url: PAGE })).rejects.toThrow(LinkQueueError.TooManyOpen);
  });
});

describe("state changes", () => {
  it("goes from queued to inProgress to done with the Fact IDs", async () => {
    const { t, user } = setup();
    await user.mutation(api.linkQueue.add, { url: PAGE });
    const started = await startOne(t);
    expect(started).toMatchObject({ status: "inProgress", startedAt: NOW });
    const factId = await makeFact(t, USER);
    await t.mutation(internal.linkQueue.finishForUser, { userId: USER, id: started.id, factIds: [factId, factId] });
    const [item] = await user.query(api.linkQueue.list, {});
    expect(item).toMatchObject({ status: "done", factCount: 1, facts: [{ id: factId, front: "Front" }] });
  });

  it("refuses more than 200 Fact IDs", async () => {
    const { t, user } = setup();
    await user.mutation(api.linkQueue.add, { url: PAGE });
    const started = await startOne(t);
    const factIds = Array.from({ length: LINK_QUEUE_LIMITS.factIds + 1 }, () => "x");
    await expect(
      t.mutation(internal.linkQueue.finishForUser, { userId: USER, id: started.id, factIds }),
    ).rejects.toThrow(LinkQueueError.TooManyFacts);
  });

  it("refuses a Fact of another user", async () => {
    const { t, user } = setup();
    await user.mutation(api.linkQueue.add, { url: PAGE });
    const started = await startOne(t);
    const foreign = await makeFact(t, OTHER);
    await expect(
      t.mutation(internal.linkQueue.finishForUser, { userId: USER, id: started.id, factIds: [foreign] }),
    ).rejects.toThrow(ErrorMessage.FactNotFound);
  });

  it("fails with a cause and then retries", async () => {
    const { t, user } = setup();
    const { id } = await user.mutation(api.linkQueue.add, { url: PAGE });
    await startOne(t);
    await t.mutation(internal.linkQueue.failForUser, { userId: USER, id, error: "No captions" });
    expect((await user.query(api.linkQueue.list, {}))[0]).toMatchObject({ status: "failed", error: "No captions" });
    await user.mutation(api.linkQueue.retry, { id });
    expect((await user.query(api.linkQueue.list, {}))[0]).toMatchObject({ status: "queued", error: null });
  });

  it("refuses to finish a link that is not in progress, and to start it twice", async () => {
    const { t, user } = setup();
    const { id } = await user.mutation(api.linkQueue.add, { url: PAGE });
    await expect(t.mutation(internal.linkQueue.finishForUser, { userId: USER, id, factIds: [] })).rejects.toThrow(
      LinkQueueError.NotInProgress,
    );
    await startOne(t);
    await expect(t.mutation(internal.linkQueue.startForUser, { userId: USER, id })).rejects.toThrow(
      LinkQueueError.NotQueued,
    );
  });

  it("removes a queued link and refuses to remove one in progress", async () => {
    const { t, user } = setup();
    const a = await user.mutation(api.linkQueue.add, { url: PAGE });
    await user.mutation(api.linkQueue.remove, { id: a.id });
    expect(await user.query(api.linkQueue.list, {})).toEqual([]);
    const b = await user.mutation(api.linkQueue.add, { url: PAGE });
    await startOne(t);
    await expect(user.mutation(api.linkQueue.remove, { id: b.id })).rejects.toThrow(LinkQueueError.NotRemovable);
  });
});

describe("reset after 24 hours", () => {
  it("puts an old inProgress item back to queued and keeps a new one", async () => {
    const { t, user } = setup();
    const old = await user.mutation(api.linkQueue.add, { url: PAGE });
    await startOne(t);
    vi.setSystemTime(NOW + LINK_STALE_MS / 2);
    const recent = await user.mutation(api.linkQueue.add, { url: "https://example.com/two" });
    await startOne(t);
    vi.setSystemTime(NOW + LINK_STALE_MS + 1);
    await t.mutation(internal.linkQueue.resetStale, {});
    const status = async (id: Id<"linkQueue">) => (await t.run((ctx) => ctx.db.get(id)))?.status;
    expect(await status(old.id)).toBe("queued");
    expect(await status(recent.id)).toBe("inProgress");
  });

  it("resets 100 items at most for each run", async () => {
    const { t } = setup();
    await t.run(async (ctx) => {
      for (let i = 0; i < LINK_QUEUE_LIMITS.resetBatchSize + 5; i++) {
        const url = `https://example.com/${i}`;
        await ctx.db.insert("linkQueue", {
          userId: USER,
          url,
          cleanUrl: url,
          kind: "website",
          status: "inProgress",
          startedAt: NOW - LINK_STALE_MS - 1,
        });
      }
    });
    await t.mutation(internal.linkQueue.resetStale, {});
    const rows = await t.run((ctx) => ctx.db.query("linkQueue").collect());
    expect(rows.filter((r) => r.status === "queued")).toHaveLength(LINK_QUEUE_LIMITS.resetBatchSize);
  });
});

describe("one user cannot see or change the queue of another user", () => {
  it("hides the items and refuses every change", async () => {
    const { t, user, other } = setup();
    const { id } = await user.mutation(api.linkQueue.add, { url: PAGE });
    expect(await other.query(api.linkQueue.list, {})).toEqual([]);
    expect(await t.query(internal.linkQueue.listForUser, { userId: OTHER, limit: 10 })).toEqual([]);
    await expect(other.mutation(api.linkQueue.remove, { id })).rejects.toThrow(LinkQueueError.NotFound);
    await expect(t.mutation(internal.linkQueue.startForUser, { userId: OTHER, id })).rejects.toThrow(
      LinkQueueError.NotFound,
    );
    expect(await t.mutation(internal.linkQueue.startForUser, { userId: OTHER })).toBeNull();
    await startOne(t);
    await expect(t.mutation(internal.linkQueue.finishForUser, { userId: OTHER, id, factIds: [] })).rejects.toThrow(
      LinkQueueError.NotFound,
    );
    await expect(t.mutation(internal.linkQueue.failForUser, { userId: OTHER, id, error: "x" })).rejects.toThrow(
      LinkQueueError.NotFound,
    );
  });

  it("does not count the open items of another user", async () => {
    const { t, user, other } = setup();
    await other.mutation(api.linkQueue.add, { url: PAGE });
    const mine = await user.mutation(api.linkQueue.add, { url: PAGE });
    expect(mine.duplicate).toBe(false);
    expect(await t.query(internal.linkQueue.listForUser, { userId: USER, limit: 10 })).toHaveLength(1);
  });
});
