import { z } from "zod";
import { nowMs } from "../lib/time";
import { OcrError, type OcrClient } from "./ocr";

export const DOCLING_CONFIG = {
  timeoutMs: 120_000,
  caller: "mentat",
} as const;

const pageSchema = z.object({
  text: z.string(),
  scanned: z.boolean(),
  ocr_confidence: z.number().nullish(),
});
const parseSchema = z.object({ pages: z.array(pageSchema) });
const errorSchema = z.object({ detail: z.string() });

async function readBody(response: Response): Promise<z.infer<typeof parseSchema>> {
  const json: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = errorSchema.safeParse(json);
    const cause = detail.success ? detail.data.detail : `HTTP status ${response.status}`;
    throw new OcrError(`The Docling call failed: ${cause}`);
  }
  const body = parseSchema.safeParse(json);
  if (!body.success) throw new OcrError("The Docling call sent an unknown answer.");
  return body.data;
}

export function createDoclingOcrClient(baseUrl: string, token: string): OcrClient {
  const url = `${baseUrl.replace(/\/+$/, "")}/parse`;
  return {
    async recognize(pdf, pageCount) {
      const started = nowMs();
      const form = new FormData();
      form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), "pages.pdf");
      const response = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(DOCLING_CONFIG.timeoutMs),
        headers: { Authorization: `Bearer ${token}`, "X-Docling-Caller": DOCLING_CONFIG.caller },
        body: form,
      });
      const body = await readBody(response);
      const usage = { tokens: 0, costUsd: 0, costIsEstimate: false, durationMs: nowMs() - started };
      if (body.pages.length !== pageCount) {
        throw new OcrError(
          `The Docling answer has ${body.pages.length} pages. The batch has ${pageCount} pages.`,
          usage,
        );
      }
      return {
        pages: body.pages.map((page) => page.text.trim()),
        confidence: body.pages.map((page) => (page.scanned ? (page.ocr_confidence ?? null) : null)),
        usage,
      };
    },
  };
}
