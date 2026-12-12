// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildPdf } from "../tests/pdfFixture";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { UNUSED_UPLOAD_LIMITS } from "./documentsPdf";
import { Role } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { OCR_CONFIG, type OcrClient, ocrLimitError, ocrPageLimitError } from "./library/ocr";
import { PDF_LIMITS } from "./library/pdfPlan";
import { UsageKind } from "./library/usage";
import schema from "./schema";

const recognize = vi.fn<OcrClient["recognize"]>();

vi.mock("./library/ocr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./library/ocr")>()),
  createOcrClient: (): OcrClient => ({ recognize: (pdf, pageCount) => recognize(pdf, pageCount) }),
}));

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const FILLER = "The quick brown fox jumps over the lazy dog. ".repeat(36);

let embeddingInputs: number[] = [];

beforeEach(() => {
  recognize.mockReset();
  recognize.mockImplementation(async (_pdf, pageCount) => ({
    pages: Array.from({ length: pageCount }, () => `Scanned text. ${FILLER}`),
    usage: { tokens: 1000, costUsd: 0.001, costIsEstimate: false, durationMs: 5 },
  }));
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  embeddingInputs = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { input?: string[] };
      if (!url.includes("embeddings")) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"tags":["foxes"]}' } }],
          }),
        );
      }
      embeddingInputs.push(body.input?.length ?? 0);
      return new Response(
        JSON.stringify({
          data: (body.input ?? []).map((_, index) => ({
            index,
            embedding: new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0.1),
          })),
          usage: { prompt_tokens: 10, cost: 0.001 },
        }),
      );
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run((ctx) => ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin }));
  return { t, admin: t.withIdentity({ subject: ADMIN }) };
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function upload({ t, admin }: Setup, bytes: Uint8Array, fileName = "book.pdf") {
  const storageId = await t.run((ctx) => ctx.storage.store(new Blob([bytes], { type: "application/pdf" })));
  return await admin.mutation(api.documentsPdf.register, { storageId, fileName });
}

async function uploadSaved(s: Setup, bytes: Uint8Array, fileName?: string) {
  const result = await upload(s, bytes, fileName);
  if (result.rejected) throw new Error(result.reason);
  return result;
}

async function runAll(t: Setup["t"]) {
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

async function load(t: Setup["t"], id: Id<"documents">) {
  return await t.run(async (ctx) => ({
    document: await ctx.db.get(id),
    chunks: await ctx.db
      .query("chunks")
      .withIndex("by_documentId", (q) => q.eq("documentId", id))
      .collect(),
    sections: await ctx.db
      .query("sections")
      .withIndex("by_documentId", (q) => q.eq("documentId", id))
      .collect(),
    files: (await ctx.db.system.query("_storage").collect()).length,
  }));
}

describe("PDF upload", () => {
  it("turns a long PDF into a ready Document in batches", async () => {
    const s = await setup();
    const pageCount = 500;
    const pages = Array.from({ length: pageCount }, (_, i) => `Page ${i + 1}. ${FILLER}`);
    const result = await uploadSaved(
      s,
      buildPdf(pages, [
        { title: "Intro", page: 0 },
        { title: "Main", page: 5 },
      ]),
    );
    expect(result.duplicate).toBe(false);

    await runAll(s.t);

    const { document, chunks, sections, files } = await load(s.t, result.documentId);
    expect(document).toMatchObject({
      status: DocumentStatus.Ready,
      kind: "pdf",
      title: "book",
    });
    expect(document?.progress).toBeUndefined();
    expect(document?.pdf?.partFileIds).toEqual([]);
    expect(document?.pdf?.pageCount).toBe(pageCount);
    const headings = sections.map((section) => section.heading);
    expect(headings[0]).toBe("Intro");
    expect(headings).toContain("Main (part 1 of 20)");
    expect(chunks.length).toBeGreaterThan(PDF_LIMITS.chunksPerEmbedBatch);
    expect(embeddingInputs.reduce((a, b) => a + b, 0)).toBe(chunks.length);
    expect(embeddingInputs.length).toBeGreaterThan(2);
    expect(files).toBe(2);
  }, 60_000);

  it("finds a duplicate by the file hash and deletes the new file", async () => {
    const s = await setup();
    const bytes = buildPdf([`One. ${FILLER}`]);
    const first = await uploadSaved(s, bytes, "a.pdf");
    const second = await uploadSaved(s, bytes, "renamed.pdf");

    expect(second).toEqual({
      rejected: false,
      documentId: first.documentId,
      duplicate: true,
    });
    const { files } = await load(s.t, first.documentId);
    expect(files).toBe(1);
  });

  it("reads a scanned PDF with OCR in batches and records the usage", async () => {
    const s = await setup();
    const pageCount = OCR_CONFIG.ocrPagesPerBatch * 2 + 2;
    const result = await uploadSaved(s, buildPdf(Array.from({ length: pageCount }, () => "")));

    await runAll(s.t);

    const { document, chunks, files } = await load(s.t, result.documentId);
    expect(document?.status).toBe(DocumentStatus.Ready);
    expect(chunks.length).toBeGreaterThan(0);
    expect(recognize.mock.calls.map(([, pages]) => pages)).toEqual([
      OCR_CONFIG.ocrPagesPerBatch,
      OCR_CONFIG.ocrPagesPerBatch,
      2,
    ]);
    expect(files).toBe(2);
    const events = await s.t.run((ctx) => ctx.db.query("usageEvents").collect());
    const ocrEvents = events.filter((event) => event.kind === UsageKind.Ocr);
    expect(ocrEvents).toHaveLength(3);
    expect(ocrEvents[0]).toMatchObject({ model: OCR_CONFIG.model, requests: 1, costUsd: 0.001 });
  });

  it("fails a scanned PDF over the OCR page limit without a model call", async () => {
    const s = await setup();
    const pageCount = OCR_CONFIG.maxOcrPages + 1;
    const result = await uploadSaved(s, buildPdf(Array.from({ length: pageCount }, () => "")));

    await runAll(s.t);

    const { document } = await load(s.t, result.documentId);
    expect(document?.status).toBe(DocumentStatus.Failed);
    expect(document?.error).toBe(ocrPageLimitError(pageCount));
    expect(recognize).not.toHaveBeenCalled();
  });

  it("refuses a batch when the daily OCR spend reaches the limit", async () => {
    const s = await setup();
    await s.t.run((ctx) =>
      ctx.db.insert("usageEvents", {
        userId: ADMIN,
        kind: UsageKind.Ocr,
        model: OCR_CONFIG.model,
        tokens: 0,
        costUsd: OCR_CONFIG.dailyLimitUsd - 0.001,
        costIsEstimate: false,
        requests: 1,
        embedMs: 0,
        totalMs: 0,
        chunkCount: 0,
      }),
    );
    const result = await uploadSaved(s, buildPdf(["", "", ""]));

    await runAll(s.t);

    const { document } = await load(s.t, result.documentId);
    expect(document?.status).toBe(DocumentStatus.Failed);
    expect(document?.error).toBe(ocrLimitError(OCR_CONFIG.dailyLimitUsd - 0.001));
    expect(recognize).not.toHaveBeenCalled();
  });

  it("fails the Document and still records the cost when the OCR answer is bad", async () => {
    const s = await setup();
    const { OcrError } = await import("./library/ocr");
    recognize.mockRejectedValue(
      new OcrError("The OCR answer is not valid JSON.", {
        tokens: 10,
        costUsd: 0.002,
        costIsEstimate: false,
        durationMs: 1,
      }),
    );
    const result = await uploadSaved(s, buildPdf(["", ""]));

    await runAll(s.t);

    const { document } = await load(s.t, result.documentId);
    expect(document?.status).toBe(DocumentStatus.Failed);
    expect(document?.error).toBe("The OCR answer is not valid JSON.");
    const events = await s.t.run((ctx) => ctx.db.query("usageEvents").collect());
    expect(events).toHaveLength(1);
  });

  it("fails a file that is not a PDF", async () => {
    const s = await setup();
    const result = await uploadSaved(s, new TextEncoder().encode("hello"));
    await runAll(s.t);
    const { document } = await load(s.t, result.documentId);
    expect(document?.status).toBe(DocumentStatus.Failed);
    expect(document?.error).toContain("not a PDF");
  });

  it("refuses a file over the size limit and deletes it", async () => {
    const s = await setup();
    const result = await upload(s, new Uint8Array(PDF_LIMITS.maxFileBytes + 1));
    expect(result).toEqual({ rejected: true, reason: expect.stringContaining("larger than") });
    const files = await s.t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
    expect(files).toBe(0);
  });

  it("starts the work again when the user retries a failed PDF", async () => {
    const s = await setup();
    recognize.mockRejectedValueOnce(new Error("The OCR call failed: HTTP status 500"));
    const result = await uploadSaved(s, buildPdf(["", ""]));
    await runAll(s.t);
    expect((await load(s.t, result.documentId)).document?.status).toBe(DocumentStatus.Failed);

    await s.admin.mutation(api.documents.retry, { id: result.documentId });

    const { document } = await load(s.t, result.documentId);
    expect(document).toMatchObject({ status: DocumentStatus.Pending });
    expect(document?.progress?.stage).toBe("reading");
    await runAll(s.t);
    const after = await load(s.t, result.documentId);
    expect(after.document?.status).toBe(DocumentStatus.Ready);
  });

  it("deletes the uploaded file and the text when the user deletes the Document", async () => {
    const s = await setup();
    const result = await uploadSaved(s, buildPdf([`One. ${FILLER}`]));
    await runAll(s.t);

    await s.admin.mutation(api.documents.remove, { id: result.documentId });

    const { files, chunks } = await load(s.t, result.documentId);
    expect(files).toBe(0);
    expect(chunks).toEqual([]);
  });
});

describe("documentsPdf.deleteUnusedUploads", () => {
  const DAY = 24 * 60 * 60 * 1000;

  function store({ t }: Setup, type?: string) {
    vi.setSystemTime(Date.now() + 1);
    return t.run((ctx) => ctx.storage.store(new Blob(["x"], type ? { type } : {})));
  }

  async function fileIds({ t }: Setup) {
    return t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).map((file) => file._id));
  }

  function sweep({ t }: Setup) {
    return t.mutation(internal.documentsPdf.deleteUnusedUploads, {});
  }

  it("deletes only an old PDF upload that no Document uses", async () => {
    const s = await setup();
    const unused = await store(s, "application/pdf");
    const saved = await uploadSaved(s, buildPdf([`One. ${FILLER}`]));
    const text = await store(s, "text/plain; charset=utf-8");
    const untyped = await store(s);
    vi.setSystemTime(Date.now() + DAY + 1);
    const young = await store(s, "application/pdf");

    expect(await sweep(s)).toEqual({ checked: 4, deleted: 1 });

    const ids = await fileIds(s);
    expect(ids).not.toContain(unused);
    expect(ids).toEqual(expect.arrayContaining([text, untyped, young]));
    const document = await s.t.run((ctx) => ctx.db.get(saved.documentId));
    expect(ids).toContain(document?.fileId);
  });

  it("checks at most 100 files in each run and continues after the last one", async () => {
    const s = await setup();
    const count = UNUSED_UPLOAD_LIMITS.filesPerRun + 1;
    for (let i = 0; i < count; i++) await store(s, "application/pdf");
    vi.setSystemTime(Date.now() + DAY + 1);

    expect(await sweep(s)).toEqual({ checked: 100, deleted: 100 });
    expect(await fileIds(s)).toHaveLength(1);
    expect(await sweep(s)).toEqual({ checked: 1, deleted: 1 });
    expect(await sweep(s)).toEqual({ checked: 0, deleted: 0 });
  });

  it("deletes an old image that has no editorFiles row and no picture Document", async () => {
    const s = await setup();
    const orphan = await store(s, "image/png");
    const registered = await store(s, "image/jpeg");
    const pictureImage = await store(s, "image/webp");
    await s.t.run(async (ctx) => {
      await ctx.db.insert("editorFiles", { userId: "u", storageId: registered, size: 1 });
      await ctx.db.insert("documents", {
        userId: "u",
        url: "https://example.com/a.webp",
        cleanUrl: "https://example.com/a.webp",
        kind: DocumentKind.Picture,
        status: DocumentStatus.Ready,
        imageFileId: pictureImage,
      });
    });
    vi.setSystemTime(Date.now() + DAY + 1);
    const young = await store(s, "image/png");

    expect(await sweep(s)).toEqual({ checked: 3, deleted: 1 });

    const ids = await fileIds(s);
    expect(ids).not.toContain(orphan);
    expect(ids).toEqual(expect.arrayContaining([registered, pictureImage, young]));
  });

  it("does not check a file two times", async () => {
    const s = await setup();
    await store(s, "text/plain");
    vi.setSystemTime(Date.now() + DAY + 1);

    expect(await sweep(s)).toEqual({ checked: 1, deleted: 0 });
    expect(await sweep(s)).toEqual({ checked: 0, deleted: 0 });
  });
});
