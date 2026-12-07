import { v } from "convex/values";

export const PDF_LIMITS = {
  /** The largest file that the app accepts. */
  maxFileBytes: 50 * 1024 * 1024,
  /** The most pages in one PDF. */
  maxPages: 1000,
  /** The count of pages that one extraction action reads. */
  pagesPerExtractBatch: 50,
  /** The count of pages in one Section when the PDF has no chapter data. */
  pagesPerFixedSection: 10,
  /** A chapter with more pages than this is divided into parts. */
  maxPagesPerPart: 25,
  /** A PDF with more chapters than this gets fixed Sections. */
  maxOutlineEntries: 300,
  /** The most Chunks in one Document. It limits the embedding cost. */
  maxChunks: 6000,
  /** The count of Chunks that one embedding action handles. */
  chunksPerEmbedBatch: 192,
  /** The count of Chunks in one insert mutation. */
  chunksPerInsert: 64,
  /** A page with fewer characters than this has no text. */
  minCharsPerTextPage: 50,
  /** The part of the pages that must have text. */
  minTextPageRatio: 0.1,
} as const;

export const SCANNED_PDF_ERROR =
  "This is a scanned PDF. It has no text that the app can read.";

/** One Section of a PDF. The page numbers start at 0 and include the last page. */
export type SectionPlan = {
  heading: string;
  startPage: number;
  endPage: number;
};

export const sectionPlanValidator = v.object({
  heading: v.string(),
  startPage: v.number(),
  endPage: v.number(),
});

export type OutlineEntry = { title: string; startPage: number };

const MAX_HEADING_LENGTH = 200;

/**
 * Makes the Sections of a PDF. Each chapter is one Section, and a long chapter is divided into parts.
 * A PDF with fewer than 2 chapters, or with too many chapters, gets Sections of a fixed number of pages.
 */
export function planSections(
  outline: readonly OutlineEntry[],
  pageCount: number
): SectionPlan[] {
  const chapters = cleanOutline(outline, pageCount);
  const base =
    chapters.length >= 2 && chapters.length <= PDF_LIMITS.maxOutlineEntries
      ? chaptersToSections(chapters, pageCount)
      : fixedSections(pageCount);
  return base.flatMap(divideLongSection);
}

function cleanOutline(
  outline: readonly OutlineEntry[],
  pageCount: number
): OutlineEntry[] {
  const sorted = outline
    .map((entry) => ({
      title: cleanHeading(entry.title),
      startPage: entry.startPage,
    }))
    .filter(
      (entry) =>
        entry.title && entry.startPage >= 0 && entry.startPage < pageCount
    )
    .sort((a, b) => a.startPage - b.startPage);
  return sorted.filter(
    (entry, i) => i === 0 || entry.startPage !== sorted[i - 1].startPage
  );
}

function chaptersToSections(
  chapters: readonly OutlineEntry[],
  pageCount: number
): SectionPlan[] {
  const sections: SectionPlan[] = [];
  if (chapters[0].startPage > 0) {
    sections.push({
      heading: "Front matter",
      startPage: 0,
      endPage: chapters[0].startPage - 1,
    });
  }
  for (const [i, chapter] of chapters.entries()) {
    sections.push({
      heading: chapter.title,
      startPage: chapter.startPage,
      endPage: (chapters[i + 1]?.startPage ?? pageCount) - 1,
    });
  }
  return sections;
}

function fixedSections(pageCount: number): SectionPlan[] {
  const size = PDF_LIMITS.pagesPerFixedSection;
  const sections: SectionPlan[] = [];
  for (let start = 0; start < pageCount; start += size) {
    const endPage = Math.min(start + size, pageCount) - 1;
    sections.push({
      heading: `Pages ${start + 1}-${endPage + 1}`,
      startPage: start,
      endPage,
    });
  }
  return sections;
}

function divideLongSection(section: SectionPlan): SectionPlan[] {
  const pages = section.endPage - section.startPage + 1;
  if (pages <= PDF_LIMITS.maxPagesPerPart) return [section];
  const partCount = Math.ceil(pages / PDF_LIMITS.maxPagesPerPart);
  const partPages = Math.ceil(pages / partCount);
  const parts: SectionPlan[] = [];
  for (let i = 0; i < partCount; i++) {
    const startPage = section.startPage + i * partPages;
    parts.push({
      heading: `${section.heading} (part ${i + 1} of ${partCount})`,
      startPage,
      endPage: Math.min(startPage + partPages, section.endPage + 1) - 1,
    });
  }
  return parts;
}

function cleanHeading(text: string): string {
  return text
    .replaceAll(/\s+/g, " ")
    .replace(/^#+\s*/, "")
    .trim()
    .slice(0, MAX_HEADING_LENGTH);
}

/** Cleans the text of one page: one paragraph with no line breaks and no split words. */
export function cleanPageText(raw: string): string {
  const text = raw
    .replaceAll(/(\p{L})-\n(\p{Ll})/gu, "$1$2")
    .replaceAll(/\s+/g, " ")
    .trim();
  return /^#{1,6}\s/.test(text) ? `\\${text}` : text;
}

/** Joins the pages into one text. Each Section starts with a "## Heading" line. */
export function buildDocumentText(
  sections: readonly SectionPlan[],
  pages: readonly string[]
): string {
  return sections
    .map((section) => {
      const body = pages
        .slice(section.startPage, section.endPage + 1)
        .filter(Boolean)
        .join("\n\n");
      return `## ${section.heading}\n\n${body}`;
    })
    .join("\n\n");
}

export function isScanned(textPages: number, pageCount: number): boolean {
  return (
    textPages === 0 ||
    textPages < Math.ceil(pageCount * PDF_LIMITS.minTextPageRatio)
  );
}

export function titleFromFileName(fileName: string): string {
  const name = fileName.replace(/^.*[\\/]/, "").replace(/\.pdf$/i, "").trim();
  return name.slice(0, 500) || "PDF";
}
