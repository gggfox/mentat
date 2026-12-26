// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { epub, navLink, page } from "../tests/support/epubFixture";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { DELETE_BATCH } from "./documentParts";
import { UNUSED_UPLOAD_LIMITS } from "./documentsPdf";
import { ErrorMessage, Role } from "./lib";
import { DocumentKind, DocumentStatus, ProgressStage } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { EPUB_LIMITS, EPUB_UPLOAD, EpubUploadError } from "./library/epub/limits";
import type { TextPack } from "./library/epub/textPack";
import { LIBRARY_MCP_CONFIG } from "./library/mcpTools";
import schema from "./schema";
import { MAX_SECTION_ROWS } from "./sections";

const modules = import.meta.glob("./**/*.ts");
const OWNER = "owner-user";
const OTHER = "other-user";
const PICTURES = ["OEBPS/a.png", "OEBPS/b.png"];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const body: { input?: string[] } = JSON.parse(String(init.body));
      if (!url.includes("embeddings")) {
        return Response.json({ choices: [{ message: { content: '{"tags":["testing"]}' } }] });
      }
      const embedding = new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0.1);
      return Response.json({
        data: (body.input ?? []).map((_, index) => ({ index, embedding })),
        usage: { prompt_tokens: 10, cost: 0.001 },
      });
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    for (const userId of [OWNER, OTHER]) await ctx.db.insert("userRoles", { userId, role: Role.Admin });
  });
  return { t, owner: t.withIdentity({ subject: OWNER }), other: t.withIdentity({ subject: OTHER }) };
}

type Setup = Awaited<ReturnType<typeof setup>>;
type User = Setup["owner"];
type T = Setup["t"];

function bookPack(planText = "Plan text."): TextPack {
  const files = epub({
    pages: {
      "ch1.xhtml": page(
        `<h1 id="c1">Agents</h1><p>Intro text.</p><h2 id="s1">Planning</h2><p>${planText}</p><pre># a comment, not a heading</pre><figure><img src="a.png" alt=""/><figcaption>The loop</figcaption></figure>`,
      ),
      "ch2.xhtml": page(
        '<h1>Memory</h1><p>Memory text.</p><p><img src="a.png" alt="Again"/></p><p><img src="b.png" alt="Store"/></p>',
      ),
    },
    nav: navLink("Agents", "ch1.xhtml#c1", navLink("Planning", "ch1.xhtml#s1")) + navLink("Memory", "ch2.xhtml"),
  });
  return {
    version: 1,
    opfPath: "OEBPS/content.opf",
    files: Object.entries(files)
      .filter(([path]) => /\.(opf|xhtml)$/.test(path))
      .map(([path, text]) => ({ path, text: String(text) })),
    pictures: PICTURES.map((path) => ({ path, width: 100, height: 50 })),
  };
}

async function store(t: T, content: string, type: string): Promise<Id<"_storage">> {
  return await t.run(async (ctx) => await ctx.storage.store(new Blob([content], { type })));
}

async function register({ t }: Setup, user: User, pack = bookPack(), pictureCount = PICTURES.length) {
  const storageId = await store(t, JSON.stringify(pack), EPUB_UPLOAD.packType);
  return await user.mutation(api.documentsEpub.register, { storageId, fileName: "test-book.epub", pictureCount });
}

async function open(s: Setup, user: User, pack?: TextPack) {
  const result = await register(s, user, pack);
  if (result.outcome !== "upload") throw new Error(result.outcome);
  return result;
}

async function addPicture(s: Setup, user: User, documentId: Id<"documents">, path: string) {
  const storageId = await store(s.t, `picture ${path}`, path.endsWith(".svg") ? "image/svg+xml" : "image/webp");
  await user.mutation(api.documentsEpub.addPictures, {
    documentId,
    pictures: [{ storageId, path, width: 100, height: 50 }],
  });
  return storageId;
}

async function runAll(t: T) {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

async function savedBook(s: Setup, user: User = s.owner, pack?: TextPack): Promise<Id<"documents">> {
  const { documentId } = await open(s, user, pack);
  for (const path of PICTURES) await addPicture(s, user, documentId, path);
  await user.mutation(api.documentsEpub.finishUpload, { documentId });
  await runAll(s.t);
  return documentId;
}

async function load(t: T, id: Id<"documents">) {
  return await t.run(async (ctx) => ({
    document: await ctx.db.get(id),
    chunks: await ctx.db.query("chunks").collect(),
    sections: await ctx.db.query("sections").collect(),
    figures: await ctx.db.query("figures").collect(),
    files: await ctx.db.system.query("_storage").collect(),
  }));
}

type Content = { type: string; text?: string; data?: string; mimeType?: string };

async function tool(s: Setup, user: User, name: string, args: Record<string, unknown>) {
  const { token } = await user.action(api.accessTokens.create, { name: "Test" });
  const response = await s.t.fetch("/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  const { result }: { result: { isError?: boolean; content: Content[] } } = await response.json();
  return result;
}

async function toolJson<Result>(s: Setup, name: string, args: Record<string, unknown>): Promise<Result> {
  const result = await tool(s, s.owner, name, args);
  expect(result.isError, result.content[0]?.text).toBeFalsy();
  return JSON.parse(result.content[0]?.text ?? "");
}

type Row = { id: string; heading: string; level: number; hasChildren: boolean };
type SectionResult = {
  text: string;
  path: string[];
  location: string;
  previousId: string | null;
  nextId: string | null;
  nextOffset: number | null;
  figures: { id: string; number: number; caption: string }[];
};

describe("book upload", () => {
  it("makes the Section tree, the Figures and the Chunks", async () => {
    const s = await setup();
    const { document, chunks, sections, figures } = await load(s.t, await savedBook(s));
    expect(document).toMatchObject({
      status: DocumentStatus.Ready,
      kind: DocumentKind.Epub,
      title: "Test Book",
      epub: { authors: ["Ada Writer"], uploadedCount: 2 },
    });
    expect(sections.map(({ heading, level, parentId }) => [heading, level, parentId])).toEqual([
      ["Agents", 1, undefined],
      ["Planning", 2, sections[0]?._id],
      ["Memory", 1, undefined],
    ]);
    expect(chunks).toHaveLength(3);
    expect(figures).toHaveLength(3);
    expect(figures.every((figure) => figure.sectionId)).toBe(true);
    expect(new Set(figures.map((figure) => figure.fileId)).size).toBe(2);
  });

  it("asks only for the missing pictures after a failed upload", async () => {
    const s = await setup();
    const { documentId } = await open(s, s.owner);
    await addPicture(s, s.owner, documentId, PICTURES[0] ?? "");
    await expect(s.owner.mutation(api.documentsEpub.finishUpload, { documentId })).rejects.toThrow(
      EpubUploadError.PicturesMissing,
    );
    await s.owner.mutation(api.documentsEpub.stopUpload, { documentId, cause: "failed" });
    expect((await load(s.t, documentId)).document).toMatchObject({
      status: DocumentStatus.Failed,
      error: EpubUploadError.Failed,
    });
    await expect(s.owner.mutation(api.documents.retry, { id: documentId })).rejects.toThrow(
      ErrorMessage.BookUploadIncomplete,
    );
    expect(await register(s, s.owner)).toEqual({ outcome: "upload", documentId, storedPaths: [PICTURES[0]] });
    await addPicture(s, s.owner, documentId, PICTURES[1] ?? "");
    await s.owner.mutation(api.documentsEpub.finishUpload, { documentId });
    await runAll(s.t);
    expect((await load(s.t, documentId)).document?.status).toBe(DocumentStatus.Ready);
    expect(await register(s, s.owner)).toEqual({ outcome: "duplicate", documentId });
  });

  it("indexes a complete book again after a failure, with no duplicate rows", async () => {
    const s = await setup();
    const id = await savedBook(s);
    const before = await load(s.t, id);
    await s.t.run((ctx) => ctx.db.patch(id, { status: DocumentStatus.Failed, error: "Model error" }));
    await s.owner.mutation(api.documents.retry, { id });
    await runAll(s.t);
    const after = await load(s.t, id);
    expect(after.document?.status).toBe(DocumentStatus.Ready);
    expect(after.chunks).toHaveLength(before.chunks.length);
    expect(after.sections).toHaveLength(before.sections.length);
    expect(after.figures).toHaveLength(before.figures.length);
    expect(after.files).toHaveLength(before.files.length);
  });

  it("refuses a second book until the first upload ends or is silent", async () => {
    const s = await setup();
    const first = await open(s, s.owner);
    expect(await register(s, s.owner, bookPack("Another book."))).toEqual({
      outcome: "rejected",
      reason: EpubUploadError.OneAtATime,
    });
    expect((await register(s, s.other, bookPack("Another book."))).outcome).toBe("upload");
    await vi.advanceTimersByTimeAsync(EPUB_UPLOAD.silentLimitMs + 1000);
    await s.t.finishInProgressScheduledFunctions();
    expect((await load(s.t, first.documentId)).document).toMatchObject({
      status: DocumentStatus.Failed,
      error: EpubUploadError.Failed,
    });
    expect((await register(s, s.owner, bookPack("Another book."))).outcome).toBe("upload");
  });

  it("refuses a picture with a wrong type, an unsafe path, or a file that is in use", async () => {
    const s = await setup();
    const { documentId } = await open(s, s.owner);
    await expect(addPicture(s, s.owner, documentId, "a.svg")).rejects.toThrow(EpubUploadError.PictureNotAllowed);
    await expect(addPicture(s, s.owner, documentId, "../a.png")).rejects.toThrow("unsafe path");
    const storageId = await addPicture(s, s.owner, documentId, "a.png");
    const again = { storageId, path: "b.png", width: 1, height: 1 };
    await expect(s.owner.mutation(api.documentsEpub.addPictures, { documentId, pictures: [again] })).rejects.toThrow(
      EpubUploadError.PictureNotAllowed,
    );
    await expect(
      s.owner.mutation(api.documentsEpub.generatePictureUrls, { documentId, count: EPUB_UPLOAD.picturesPerBatch + 1 }),
    ).rejects.toThrow(EpubUploadError.PictureCount);
  });

  it("refuses more pictures than the book has, and more bytes than the limit", async () => {
    const s = await setup();
    const { documentId } = await open(s, s.owner);
    for (const path of PICTURES) await addPicture(s, s.owner, documentId, path);
    await expect(addPicture(s, s.owner, documentId, "c.png")).rejects.toThrow(EpubUploadError.PictureCount);
    await s.t.run(async (ctx) => {
      const epubState = (await ctx.db.get(documentId))?.epub;
      if (!epubState) throw new Error("no book");
      const uploadedBytes = EPUB_LIMITS.maxPicturesBytes;
      await ctx.db.patch(documentId, { epub: { ...epubState, uploadedCount: 1, uploadedBytes } });
    });
    await expect(addPicture(s, s.owner, documentId, "c.png")).rejects.toThrow(EpubUploadError.PictureSize);
  });

  it("shows the cause when the text of the book is not valid", async () => {
    const s = await setup();
    const storageId = await store(s.t, "{}", EPUB_UPLOAD.packType);
    const result = await s.owner.mutation(api.documentsEpub.register, {
      storageId,
      fileName: "x.epub",
      pictureCount: 0,
    });
    if (result.outcome !== "upload") throw new Error(result.outcome);
    await s.owner.mutation(api.documentsEpub.finishUpload, { documentId: result.documentId });
    await runAll(s.t);
    expect((await load(s.t, result.documentId)).document).toMatchObject({
      status: DocumentStatus.Failed,
      error: "This file is not a valid EPUB book.",
    });
  });
});

describe("book storage", () => {
  it("keeps the text and the Figures in the daily file cleanup, and deletes an unused text", async () => {
    const s = await setup();
    const id = await savedBook(s);
    const unused = await store(s.t, "unused", EPUB_UPLOAD.packType);
    const before = await load(s.t, id);
    vi.advanceTimersByTime(UNUSED_UPLOAD_LIMITS.minAgeMs + 1000);
    await s.t.mutation(internal.documentsPdf.deleteUnusedUploads, {});
    const left = (await load(s.t, id)).files.map((file) => file._id);
    expect(left).toEqual(before.files.map((file) => file._id).filter((fileId) => fileId !== unused));
  });

  it("deletes a large book in batches, with all files", async () => {
    const s = await setup();
    const id = await savedBook(s);
    await s.t.run(async (ctx) => {
      const [chunk] = await ctx.db.query("chunks").take(1);
      if (!chunk) throw new Error("no Chunk");
      const { _id, _creationTime, ...row } = chunk;
      for (let i = 0; i < DELETE_BATCH.chunks; i++) await ctx.db.insert("chunks", row);
    });
    await s.owner.mutation(api.documents.remove, { id });
    const first = await load(s.t, id);
    expect(first.document).toBeNull();
    expect(first.chunks.length).toBeGreaterThan(0);
    await runAll(s.t);
    const { chunks, sections, figures, files } = await load(s.t, id);
    expect([chunks, sections, figures, files]).toEqual([[], [], [], []]);
  });

  it("stays the same in a Library rebuild", async () => {
    const s = await setup();
    const id = await savedBook(s);
    const before = await load(s.t, id);
    const result = await s.t.action(internal.libraryRebuild.rebuild, { userId: OWNER, limit: 5 });
    expect(result).toMatchObject({ rebuilt: 0, skipped: 1 });
    expect((await load(s.t, id)).sections).toEqual(before.sections);
  });
});

describe("the book tools", () => {
  it("reads a book from the chapters to one picture", async () => {
    const s = await setup();
    const documentId = await savedBook(s);
    const book = await toolJson<{ authors: string[]; sections: Row[]; truncated: boolean }>(s, "get_document", {
      id: documentId,
    });
    expect(book.authors).toEqual(["Ada Writer"]);
    expect(book.sections.map((row) => [row.heading, row.hasChildren])).toEqual([
      ["Agents", true],
      ["Memory", false],
    ]);
    const inside = await toolJson<{ sections: Row[] }>(s, "list_sections", {
      documentId,
      parentId: book.sections[0]?.id,
    });
    expect(inside.sections.map((row) => row.heading)).toEqual(["Planning"]);
    const section = await toolJson<SectionResult>(s, "get_section", { id: inside.sections[0]?.id });
    expect(section).toMatchObject({
      path: ["Agents", "Planning"],
      location: "Agents > Planning",
      previousId: book.sections[0]?.id,
      nextId: book.sections[1]?.id,
      nextOffset: null,
      figures: [{ number: 1, caption: "The loop" }],
    });
    expect(section.text).toContain("Plan text.");
    expect(section.text).toContain("# a comment, not a heading");
    expect(section.text).toContain("[[Figure 1: The loop]]");
    const figure = await tool(s, s.owner, "get_figure", { id: section.figures[0]?.id });
    expect(figure.content).toEqual([
      { type: "text", text: expect.stringContaining("The loop") },
      { type: "image", data: btoa(`picture ${PICTURES[0]}`), mimeType: "image/webp" },
    ]);
  });

  it("gives a long Section in parts", async () => {
    const s = await setup();
    const documentId = await savedBook(s, s.owner, bookPack("Many words. ".repeat(5000)));
    const [, planning] = (await load(s.t, documentId)).sections;
    const first = await toolJson<SectionResult>(s, "get_section", { id: planning?._id });
    expect(first.text).toHaveLength(LIBRARY_MCP_CONFIG.maxSectionChars);
    const second = await toolJson<SectionResult>(s, "get_section", { id: planning?._id, offset: first.nextOffset });
    expect(second.nextOffset).toBeNull();
    expect(first.text + second.text).toContain("[[Figure 1: The loop]]");
  });

  it("finds a word of a book Section and gives its place", async () => {
    const s = await setup();
    const documentId = await savedBook(s, s.owner, bookPack("The zephyrium rule."));
    const planning = (await load(s.t, documentId)).sections[1];
    const results = await toolJson<{ matchedBy: string }[]>(s, "search", { query: "zephyrium" });
    expect(results[0]).toMatchObject({
      documentId,
      sectionId: planning?._id,
      location: "Agents > Planning",
      matchedBy: "both",
    });
    expect(results.slice(1).every((result) => result.matchedBy === "meaning")).toBe(true);
  });

  it("gives the location and the Section ID in a search", async () => {
    const s = await setup();
    const documentId = await savedBook(s);
    const planning = (await load(s.t, documentId)).sections[1];
    const results = await toolJson<{ sectionId: string; location: string }[]>(s, "search", { query: "plan" });
    expect(results).toContainEqual(
      expect.objectContaining({ sectionId: planning?._id, location: "Agents > Planning" }),
    );
  });

  it("lists the Sections of an old Document as level 1, 200 at a time", async () => {
    const s = await setup();
    const documentId = await s.t.run(async (ctx) => {
      const id = await ctx.db.insert("documents", {
        userId: OWNER,
        url: "https://example.com",
        cleanUrl: "https://example.com",
        kind: DocumentKind.WebPage,
        status: DocumentStatus.Ready,
      });
      for (let order = 0; order <= MAX_SECTION_ROWS; order++) {
        await ctx.db.insert("sections", { userId: OWNER, documentId: id, heading: `Part ${order}`, order });
      }
      return id;
    });
    const list = await toolJson<{ sections: Row[]; truncated: boolean }>(s, "list_sections", { documentId });
    expect(list.sections).toHaveLength(MAX_SECTION_ROWS);
    expect(list.sections[0]).toMatchObject({ heading: "Part 0", level: 1, hasChildren: false });
    expect(list.truncated).toBe(true);
    const rest = await toolJson<{ sections: Row[] }>(s, "list_sections", {
      documentId,
      afterOrder: MAX_SECTION_ROWS - 1,
    });
    expect(rest.sections.map((row) => row.heading)).toEqual([`Part ${MAX_SECTION_ROWS}`]);
  });
});

describe("the owner of a book", () => {
  it("is the only user who can list, read or search it", async () => {
    const s = await setup();
    const documentId = await savedBook(s);
    const { sections, figures } = await load(s.t, documentId);
    const calls: [string, Record<string, unknown>][] = [
      ["get_document", { id: documentId }],
      ["list_sections", { documentId }],
      ["list_sections", { documentId, parentId: sections[0]?._id }],
      ["get_section", { id: sections[0]?._id }],
      ["get_figure", { id: figures[0]?._id }],
    ];
    for (const [name, args] of calls) {
      const result = await tool(s, s.other, name, args);
      expect(result.isError, name).toBe(true);
      expect(result.content[0]?.text).toContain("not found");
    }
    const search = await tool(s, s.other, "search", { query: "plan" });
    expect(search.content[0]?.text).toBe("[]");
    expect(await s.other.query(api.documents.list, {})).toEqual([]);
  });

  it("is the only user who can change it", async () => {
    const s = await setup();
    const { documentId } = await open(s, s.owner);
    const pack = (await load(s.t, documentId)).document?.fileId;
    if (!pack) throw new Error("no file");
    const attempts = [
      s.other.mutation(api.documentsEpub.generatePictureUrls, { documentId, count: 1 }),
      addPicture(s, s.other, documentId, "a.png"),
      s.other.mutation(api.documentsEpub.finishUpload, { documentId }),
      s.other.mutation(api.documentsEpub.stopUpload, { documentId, cause: "stopped" }),
      s.other.mutation(api.documents.retry, { id: documentId }),
      s.other.mutation(api.documents.remove, { id: documentId }),
      s.other.mutation(api.documentsEpub.register, { storageId: pack, fileName: "x.epub", pictureCount: 0 }),
    ];
    for (const attempt of await Promise.allSettled(attempts)) expect(attempt.status).toBe("rejected");
    expect((await load(s.t, documentId)).document).toMatchObject({
      status: DocumentStatus.Pending,
      progress: { stage: ProgressStage.Uploading, done: 0, total: 2 },
    });
  });
});
