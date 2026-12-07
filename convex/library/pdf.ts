"use node";

import type { getDocumentProxy } from "unpdf";
import { type OutlineEntry, cleanPageText } from "./pdfPlan";

type PDFDocumentProxy = Awaited<ReturnType<typeof getDocumentProxy>>;

/** Opens a PDF. It throws a plain message when the file is not a readable PDF. */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const header = new TextDecoder().decode(bytes.subarray(0, 5));
  if (header !== "%PDF-") throw new Error("The file is not a PDF.");
  const { getDocumentProxy } = await import("unpdf");
  try {
    return await getDocumentProxy(new Uint8Array(bytes));
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(`The app cannot read this PDF: ${cause}`);
  }
}

export async function readTitle(
  pdf: PDFDocumentProxy
): Promise<string | undefined> {
  try {
    const { info } = await pdf.getMetadata();
    const title = (info as { Title?: unknown } | undefined)?.Title;
    return typeof title === "string" && title.trim() ? title.trim() : undefined;
  } catch {
    return undefined;
  }
}

/** Gets the top-level chapters of the PDF with their first page. A PDF with no chapter data gives an empty list. */
export async function readOutline(
  pdf: PDFDocumentProxy
): Promise<OutlineEntry[]> {
  const outline = await pdf.getOutline().catch(() => null);
  if (!outline) return [];
  const entries: OutlineEntry[] = [];
  for (const item of outline) {
    const startPage = await destinationPage(pdf, item.dest);
    if (startPage !== null) entries.push({ title: item.title, startPage });
  }
  return entries;
}

async function destinationPage(
  pdf: PDFDocumentProxy,
  dest: unknown
): Promise<number | null> {
  try {
    const resolved =
      typeof dest === "string" ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(resolved)) return null;
    const target: unknown = resolved[0];
    if (typeof target === "number") return target;
    if (target && typeof target === "object") {
      return await pdf.getPageIndex(target as Parameters<typeof pdf.getPageIndex>[0]);
    }
    return null;
  } catch {
    return null;
  }
}

/** Gets the cleaned text of the pages from `from` up to, but not including, `to`. Page numbers start at 0. */
export async function extractPages(
  pdf: PDFDocumentProxy,
  from: number,
  to: number
): Promise<string[]> {
  const texts: string[] = [];
  for (let index = from; index < to; index++) {
    const page = await pdf.getPage(index + 1);
    const content = await page.getTextContent();
    let raw = "";
    for (const item of content.items) {
      if ("str" in item) raw += item.str + (item.hasEOL ? "\n" : "");
    }
    texts.push(cleanPageText(raw));
    page.cleanup();
  }
  return texts;
}
