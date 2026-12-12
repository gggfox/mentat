// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "./_generated/api";
import { DocumentStatus } from "./library/document";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const OLD_HTML =
  "<html><head><title>Old</title></head><body><article><p>The first text of the page.</p></article></body></html>";
const NEW_HTML =
  "<html><head><title>New</title></head><body><article><p>The second text of the page.</p></article></body></html>";

function mockPage(html: string | Error) {
  const fetchMock = vi.fn(async () => {
    if (html instanceof Error) throw html;
    return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function setupDocument() {
  const t = convexTest(schema, modules);
  const documentId = await t.run(async (ctx) => {
    const { extractArticle } = await import("./library/extractArticle");
    const textFileId = await ctx.storage.store(new Blob([extractArticle(OLD_HTML, "https://example.com/post").text]));
    return await ctx.db.insert("documents", {
      userId: "admin-user",
      url: "https://example.com/post",
      cleanUrl: "https://example.com/post",
      kind: "webPage",
      status: DocumentStatus.Ready,
      textFileId,
      title: "Old",
    });
  });
  return { t, documentId };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("documentsRefresh.refresh", () => {
  it("keeps the Document when the text has the same hash", async () => {
    const { t, documentId } = await setupDocument();
    const before = await t.run((ctx) => ctx.db.get(documentId));
    mockPage(OLD_HTML);

    await t.action(internal.documentsRefresh.refresh, { documentId });

    expect(await t.run((ctx) => ctx.db.get(documentId))).toEqual(before);
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs).toEqual([]);
  });

  it("sets the new text and starts the indexing when the text changed", async () => {
    const { t, documentId } = await setupDocument();
    mockPage(NEW_HTML);

    await t.action(internal.documentsRefresh.refresh, { documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document).toMatchObject({ status: DocumentStatus.Pending, title: "New" });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((job) => job.name)).toEqual(["documentsIndex:index"]);
  });

  it("keeps the old text and the ready status when the fetch fails", async () => {
    const { t, documentId } = await setupDocument();
    const before = await t.run((ctx) => ctx.db.get(documentId));
    mockPage(new Error("network down"));

    await t.action(internal.documentsRefresh.refresh, { documentId });

    expect(await t.run((ctx) => ctx.db.get(documentId))).toEqual(before);
  });

  it("does not fetch a Document that is not ready", async () => {
    const { t, documentId } = await setupDocument();
    await t.run((ctx) => ctx.db.patch(documentId, { status: DocumentStatus.Pending }));
    const fetchMock = mockPage(NEW_HTML);

    await t.action(internal.documentsRefresh.refresh, { documentId });

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
