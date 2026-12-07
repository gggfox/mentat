// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage, Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { TAG_MODEL_CONFIG } from "./library/selectTags";
import { TagError } from "./library/tag";
import { FactType } from "./review/fact";
import { UsageKind } from "./library/usage";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER_ADMIN = "other-admin-user";
const MEMBER = "member-user";

type ChatRequest = { model: string; messages: { role: string; content: string }[] };
let requests: ChatRequest[] = [];
let llmAnswer = '{"tags":["rag"]}';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  requests = [];
  llmAnswer = '{"tags":["rag"]}';
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      requests.push(JSON.parse(init.body as string) as ChatRequest);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: llmAnswer } }],
          usage: { prompt_tokens: 90, completion_tokens: 10, total_tokens: 100, cost: 0.0002 },
        })
      );
    })
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER_ADMIN, role: Role.Admin });
  });
  return {
    t,
    admin: t.withIdentity({ subject: ADMIN }),
    otherAdmin: t.withIdentity({ subject: OTHER_ADMIN }),
    member: t.withIdentity({ subject: MEMBER }),
  };
}

type Test = Awaited<ReturnType<typeof setup>>["t"];

async function insertDocument(
  t: Test,
  userId = ADMIN,
  url = "https://example.com/a"
): Promise<Id<"documents">> {
  return await t.run(async (ctx) => {
    const textFileId = await ctx.storage.store(new Blob(["Retrieval with vectors."]));
    return await ctx.db.insert("documents", {
      userId,
      url,
      cleanUrl: url,
      title: "RAG",
      kind: "webPage",
      status: DocumentStatus.Ready,
      textFileId,
    });
  });
}

async function tagNames(
  admin: Awaited<ReturnType<typeof setup>>["admin"],
  documentId: Id<"documents">
): Promise<string[]> {
  const documents = await admin.query(api.documents.list, {});
  return documents.find((d) => d._id === documentId)?.tags.map((tag) => tag.name) ?? [];
}

async function factTagNames(t: Test, factId: Id<"facts">): Promise<string[]> {
  return await t.run(async (ctx) => {
    const links = await ctx.db
      .query("factTags")
      .withIndex("by_factId_and_position", (q) => q.eq("factId", factId))
      .collect();
    const names: string[] = [];
    for (const link of links) names.push((await ctx.db.get(link.tagId))!.name);
    return names;
  });
}

async function tagId(t: Test, name: string): Promise<Id<"tags">> {
  const tag = await t.run((ctx) =>
    ctx.db
      .query("tags")
      .withIndex("by_userId_and_key", (q) => q.eq("userId", ADMIN).eq("key", name))
      .unique()
  );
  if (!tag) throw new Error(`No Tag ${name}`);
  return tag._id;
}

describe("documents.setTags", () => {
  it("adds, removes, and reorders the Tags of a Document", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);

    await admin.mutation(api.documents.setTags, { id: documentId, tags: ["rag", "search"] });
    expect(await tagNames(admin, documentId)).toEqual(["rag", "search"]);

    await admin.mutation(api.documents.setTags, {
      id: documentId,
      tags: ["search", "rag", "vectors"],
    });
    expect(await tagNames(admin, documentId)).toEqual(["search", "rag", "vectors"]);

    await admin.mutation(api.documents.setTags, { id: documentId, tags: ["vectors"] });
    expect(await tagNames(admin, documentId)).toEqual(["vectors"]);
  });

  it("puts each new Tag in the Tag list once and reuses a Tag with a different case", async () => {
    const { t, admin } = await setup();
    const first = await insertDocument(t, ADMIN, "https://example.com/1");
    const second = await insertDocument(t, ADMIN, "https://example.com/2");

    await admin.mutation(api.documents.setTags, { id: first, tags: ["RAG"] });
    await admin.mutation(api.documents.setTags, { id: second, tags: ["rag"] });

    expect(await admin.query(api.tags.list, {})).toHaveLength(1);
    expect(await tagNames(admin, second)).toEqual(["RAG"]);
  });

  it("records each manual change as test data for the Tag eval", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    await admin.mutation(api.documents.setTags, { id: documentId, tags: ["rag"] });
    await admin.mutation(api.documents.setTags, { id: documentId, tags: ["rag", "search"] });
    await admin.mutation(api.documents.setTags, { id: documentId, tags: ["rag", "search"] });

    const edits = await t.run((ctx) => ctx.db.query("tagEdits").collect());
    expect(edits.map(({ before, after }) => ({ before, after }))).toEqual([
      { before: [], after: ["rag"] },
      { before: ["rag"], after: ["rag", "search"] },
    ]);
    expect(edits[0]).toMatchObject({ userId: ADMIN, documentId });
  });

  it("refuses zero Tags, more than five Tags, and a repeated Tag", async () => {
    const { t, admin } = await setup();
    const id = await insertDocument(t);

    await expect(admin.mutation(api.documents.setTags, { id, tags: [] })).rejects.toThrow(
      TagError.TooFewTags
    );
    await expect(
      admin.mutation(api.documents.setTags, { id, tags: ["a", "b", "c", "d", "e", "f"] })
    ).rejects.toThrow(TagError.TooManyTags);
    await expect(
      admin.mutation(api.documents.setTags, { id, tags: ["a", "A"] })
    ).rejects.toThrow(TagError.RepeatedTag);
  });

  it("refuses a member and the Document of another user", async () => {
    const { t, member, otherAdmin } = await setup();
    const id = await insertDocument(t);

    await expect(
      member.mutation(api.documents.setTags, { id, tags: ["rag"] })
    ).rejects.toThrow(ErrorMessage.NotAuthorized);
    await expect(
      otherAdmin.mutation(api.documents.setTags, { id, tags: ["rag"] })
    ).rejects.toThrow(ErrorMessage.DocumentNotFound);
  });
});

describe("documents.list with a Tag filter", () => {
  it("lists only the Documents that have the Tag", async () => {
    const { t, admin, otherAdmin } = await setup();
    const first = await insertDocument(t, ADMIN, "https://example.com/1");
    const second = await insertDocument(t, ADMIN, "https://example.com/2");
    await admin.mutation(api.documents.setTags, { id: first, tags: ["rag"] });
    await admin.mutation(api.documents.setTags, { id: second, tags: ["search", "rag"] });
    const searchId = await tagId(t, "search");

    const filtered = await admin.query(api.documents.list, { tagId: searchId });
    expect(filtered.map((d) => d._id)).toEqual([second]);
    expect(await admin.query(api.documents.list, { tagId: await tagId(t, "rag") })).toHaveLength(2);
    expect(await otherAdmin.query(api.documents.list, { tagId: searchId })).toEqual([]);
  });
});

describe("tags.merge", () => {
  it("gives each Document of the old Tag the new Tag and deletes the old Tag", async () => {
    const { t, admin } = await setup();
    const id = await insertDocument(t);
    const other = await insertDocument(t, ADMIN, "https://example.com/b");
    await admin.mutation(api.documents.setTags, { id, tags: ["ml", "llm"] });
    await admin.mutation(api.documents.setTags, { id: other, tags: ["large language models"] });

    await admin.mutation(api.tags.merge, {
      from: await tagId(t, "llm"),
      into: await tagId(t, "large language models"),
    });

    expect(await tagNames(admin, id)).toEqual(["ml", "large language models"]);
    expect((await admin.query(api.tags.list, {})).map((tag) => tag.name)).toEqual([
      "large language models",
      "ml",
    ]);
  });

  it("keeps the new Tag at the better position when a Document has the two Tags", async () => {
    const { t, admin } = await setup();
    const id = await insertDocument(t);
    await admin.mutation(api.documents.setTags, { id, tags: ["ai", "llm", "ml"] });

    await admin.mutation(api.tags.merge, {
      from: await tagId(t, "llm"),
      into: await tagId(t, "ml"),
    });

    expect(await tagNames(admin, id)).toEqual(["ai", "ml"]);
  });

  it("changes the Fact Tags with the same better position rule", async () => {
    const { t, admin } = await setup();
    const fact = { type: FactType.Basic, front: "Front", back: "Back" };
    const both = await admin.mutation(api.facts.create, { ...fact, tags: ["ai", "llm", "ml"] });
    const old = await admin.mutation(api.facts.create, { ...fact, tags: ["llm", "ai"] });

    await admin.mutation(api.tags.merge, {
      from: await tagId(t, "llm"),
      into: await tagId(t, "ml"),
    });

    expect(await factTagNames(t, both)).toEqual(["ai", "ml"]);
    expect(await factTagNames(t, old)).toEqual(["ml", "ai"]);
    const links = await t.run((ctx) => ctx.db.query("factTags").collect());
    expect(links.map((link) => link.position).sort()).toEqual([0, 0, 1, 1]);
  });

  it("refuses the same Tag two times and the Tag of another user", async () => {
    const { t, admin, otherAdmin } = await setup();
    const id = await insertDocument(t);
    await admin.mutation(api.documents.setTags, { id, tags: ["a", "b"] });
    const a = await tagId(t, "a");
    const b = await tagId(t, "b");

    await expect(admin.mutation(api.tags.merge, { from: a, into: a })).rejects.toThrow(
      TagError.MergeIntoSelf
    );
    await expect(otherAdmin.mutation(api.tags.merge, { from: a, into: b })).rejects.toThrow(
      TagError.TagNotFound
    );
  });
});

describe("documentsTag.select", () => {
  it("saves the LLM Tags, sends the Tag list, and records a Usage event", async () => {
    const { t, admin } = await setup();
    const tagged = await insertDocument(t, ADMIN, "https://example.com/old");
    await admin.mutation(api.documents.setTags, { id: tagged, tags: ["vectors"] });
    const id = await insertDocument(t);
    llmAnswer = '{"tags":["Vectors","retrieval"]}';

    await t.action(internal.documentsTag.select, { documentId: id, replace: false });

    expect(await tagNames(admin, id)).toEqual(["vectors", "retrieval"]);
    expect(requests[0].model).toBe(TAG_MODEL_CONFIG.model);
    expect(requests[0].messages[1].content).toContain("<existing_tags>\nvectors\n");
    const events = await t.run((ctx) => ctx.db.query("usageEvents").collect());
    expect(events).toEqual([
      expect.objectContaining({
        userId: ADMIN,
        kind: UsageKind.Tagging,
        documentId: id,
        tokens: 100,
        costUsd: 0.0002,
        costIsEstimate: false,
      }),
    ]);
    expect(await t.run((ctx) => ctx.db.query("tagEdits").collect())).toEqual([
      expect.objectContaining({ documentId: tagged }),
    ]);
  });

  it.each([
    ["zero Tags", '{"tags":[]}', TagError.TooFewTags],
    ["six Tags", '{"tags":["a","b","c","d","e","f"]}', TagError.TooManyTags],
    ["a repeated Tag", '{"tags":["rag","RAG"]}', TagError.RepeatedTag],
  ])("refuses a result with %s but records the cost", async (_name, answer, error) => {
    const { t, admin } = await setup();
    const id = await insertDocument(t);
    llmAnswer = answer;

    await expect(
      t.action(internal.documentsTag.select, { documentId: id, replace: false })
    ).rejects.toThrow(error);

    expect(await tagNames(admin, id)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("usageEvents").collect())).toHaveLength(1);
  });

  it("keeps the Tags of a tagged Document unless it must replace them", async () => {
    const { t, admin } = await setup();
    const id = await insertDocument(t);
    await admin.mutation(api.documents.setTags, { id, tags: ["mine"] });

    await t.action(internal.documentsTag.select, { documentId: id, replace: false });
    expect(requests).toHaveLength(0);
    expect(await tagNames(admin, id)).toEqual(["mine"]);

    await t.action(internal.documentsTag.select, { documentId: id, replace: true });
    expect(await tagNames(admin, id)).toEqual(["rag"]);
  });

  it("makes no LLM call when the owner is not an admin", async () => {
    const { t } = await setup();
    const id = await insertDocument(t, MEMBER);

    await t.action(internal.documentsTag.select, { documentId: id, replace: false });

    expect(requests).toHaveLength(0);
  });
});

describe("Tag selection jobs", () => {
  it("starts after a good extraction", async () => {
    const { t, admin } = await setup();
    const { documentId } = await admin.mutation(api.documents.save, {
      url: "https://example.com/new",
    });
    const textFileId = await t.run((ctx) => ctx.storage.store(new Blob(["Text"])));

    await t.mutation(internal.documents.finishExtraction, {
      documentId,
      title: "New",
      textFileId,
    });

    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((job) => job.name)).toContain("documentsTag:select");
  });

  it("starts again when an admin asks for new Tags, and refuses a member", async () => {
    const { t, admin, member } = await setup();
    const id = await insertDocument(t);

    await admin.mutation(api.documents.suggestTags, { id });
    await expect(member.mutation(api.documents.suggestTags, { id })).rejects.toThrow(
      ErrorMessage.NotAuthorized
    );

    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs).toEqual([
      expect.objectContaining({ name: "documentsTag:select", args: [{ documentId: id, replace: true }] }),
    ]);
  });
});

describe("documents.remove", () => {
  it("deletes the Tag links of the Document and keeps the Tags", async () => {
    const { t, admin } = await setup();
    const id = await insertDocument(t);
    await admin.mutation(api.documents.setTags, { id, tags: ["rag"] });

    await admin.mutation(api.documents.remove, { id });

    expect(await t.run((ctx) => ctx.db.query("documentTags").collect())).toEqual([]);
    expect(await admin.query(api.tags.list, {})).toHaveLength(1);
  });
});
