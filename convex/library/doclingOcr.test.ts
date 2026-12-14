import { afterEach, describe, expect, it, vi } from "vitest";
import { createDoclingOcrClient } from "./doclingOcr";
import { OcrError } from "./ocr";

afterEach(() => vi.unstubAllGlobals());

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const PDF = new Uint8Array([37, 80, 68, 70]);

describe("createDoclingOcrClient", () => {
  it("sends the PDF with the Bearer token and returns the page texts and confidence", async () => {
    const fetchMock = stubFetch(
      Response.json({
        page_count: 2,
        pages: [
          { page: 1, text: " one ", scanned: true, ocr_confidence: 0.9 },
          { page: 2, text: "two", scanned: false, ocr_confidence: null },
        ],
      }),
    );
    const result = await createDoclingOcrClient("https://docling.test/", "secret").recognize(PDF, 2);
    expect(result.pages).toEqual(["one", "two"]);
    expect(result.confidence).toEqual([0.9, null]);
    expect(result.usage).toMatchObject({ tokens: 0, costUsd: 0, costIsEstimate: false });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://docling.test/parse");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer secret" });
    expect(init?.body).toBeInstanceOf(FormData);
  });

  it("throws the Docling detail message on an HTTP error", async () => {
    stubFetch(Response.json({ detail: "Invalid or missing token." }, { status: 401 }));
    await expect(createDoclingOcrClient("https://docling.test", "bad").recognize(PDF, 1)).rejects.toThrow(
      "Invalid or missing token.",
    );
  });

  it("throws on an answer with an unknown shape", async () => {
    stubFetch(Response.json({ pages: "no" }));
    await expect(createDoclingOcrClient("https://docling.test", "t").recognize(PDF, 1)).rejects.toThrow(
      "unknown answer",
    );
  });

  it("throws an OcrError with zero cost when the page count differs", async () => {
    stubFetch(Response.json({ pages: [{ text: "a", scanned: true, ocr_confidence: 0.5 }] }));
    const error = await createDoclingOcrClient("https://docling.test", "t")
      .recognize(PDF, 2)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(OcrError);
    expect(error instanceof OcrError && error.usage?.costUsd).toBe(0);
  });
});
