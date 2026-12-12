import { PDFDocument } from "pdf-lib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPdf } from "../../tests/pdfFixture";
import {
  buildOcrRequest,
  createOpenRouterOcrClient,
  estimateOcrCostUsd,
  maxBatchCostUsd,
  OCR_CONFIG,
  OcrError,
  ocrBatchEnd,
  parseOcrPages,
  slicePdf,
  wouldExceedDailyLimit,
} from "./ocr";

afterEach(() => vi.unstubAllGlobals());

describe("parseOcrPages", () => {
  it("trims the text of each page", () => {
    expect(parseOcrPages('{"pages":[" one ","two"]}', 2)).toEqual(["one", "two"]);
  });

  it("refuses an answer that is not JSON", () => {
    expect(() => parseOcrPages("no", 1)).toThrow("not valid JSON");
  });

  it("refuses an answer with the wrong schema", () => {
    expect(() => parseOcrPages('{"text":"a"}', 1)).toThrow("does not match the schema");
  });

  it("refuses an answer with the wrong count of pages", () => {
    expect(() => parseOcrPages('{"pages":["a"]}', 2)).toThrow("has 1 pages");
  });
});

describe("OCR cost and limit", () => {
  it("calculates the cost from the price per million tokens", () => {
    expect(estimateOcrCostUsd(1_000_000, 1_000_000)).toBeCloseTo(0.5);
  });

  it("allows a batch while spent plus the maximum batch cost is within the limit", () => {
    expect(wouldExceedDailyLimit(0)).toBe(false);
    expect(wouldExceedDailyLimit(OCR_CONFIG.dailyLimitUsd - maxBatchCostUsd())).toBe(false);
  });

  it("refuses a batch when spent plus the maximum batch cost is over the limit", () => {
    expect(wouldExceedDailyLimit(OCR_CONFIG.dailyLimitUsd - maxBatchCostUsd() + 0.0001)).toBe(true);
    expect(wouldExceedDailyLimit(OCR_CONFIG.dailyLimitUsd)).toBe(true);
  });
});

describe("batches and slices", () => {
  it("ends the last batch at the page count", () => {
    expect(ocrBatchEnd(0, 12)).toBe(OCR_CONFIG.ocrPagesPerBatch);
    expect(ocrBatchEnd(10, 12)).toBe(12);
  });

  it("cuts the pages of a batch out of a PDF", async () => {
    const bytes = buildPdf(["a", "b", "c", "d", "e"]);
    const slice = await slicePdf(bytes, 1, 4);
    expect((await PDFDocument.load(slice)).getPageCount()).toBe(3);
  });
});

describe("OpenRouter OCR client", () => {
  it("sends the slice as a file part with the native PDF engine", () => {
    const request = buildOcrRequest(new Uint8Array([37, 80, 68, 70]));
    expect(request.model).toBe(OCR_CONFIG.model);
    expect(request.plugins).toEqual([{ id: "file-parser", pdf: { engine: "native" } }]);
    const content = request.messages.at(1)?.content;
    expect(Array.isArray(content) && content[1]).toMatchObject({
      type: "file",
      file: { file_data: expect.stringMatching(/^data:application\/pdf;base64,/) },
    });
  });

  it("returns the pages and the reported cost", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          choices: [{ message: { content: '{"pages":["one","two"]}' } }],
          usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.0003 },
        }),
      ),
    );
    const result = await createOpenRouterOcrClient("key").recognize(new Uint8Array(), 2);
    expect(result.pages).toEqual(["one", "two"]);
    expect(result.usage).toMatchObject({ tokens: 150, costUsd: 0.0003, costIsEstimate: false });
  });

  it("estimates the cost when OpenRouter sends none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          choices: [{ message: { content: '{"pages":["one"]}' } }],
          usage: { prompt_tokens: 1000, completion_tokens: 1000 },
        }),
      ),
    );
    const result = await createOpenRouterOcrClient("key").recognize(new Uint8Array(), 1);
    expect(result.usage.costIsEstimate).toBe(true);
    expect(result.usage.costUsd).toBeCloseTo(estimateOcrCostUsd(1000, 1000));
  });

  it("keeps the usage of a paid call with a bad answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ choices: [{ message: { content: "nope" } }], usage: { prompt_tokens: 10, cost: 0.01 } }),
      ),
    );
    const error = await createOpenRouterOcrClient("key")
      .recognize(new Uint8Array(), 1)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OcrError);
    expect(error instanceof OcrError && error.usage?.costUsd).toBe(0.01);
  });

  it("throws the OpenRouter error message on an HTTP error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: { message: "bad key" } }, { status: 401 })),
    );
    await expect(createOpenRouterOcrClient("key").recognize(new Uint8Array(), 1)).rejects.toThrow("bad key");
  });
});
