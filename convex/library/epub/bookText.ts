import { chunkText } from "../chunker";
import type { Book } from "./readBook";

export type TextSpan = { textStart: number; charCount: number };

export function writeBookText(sections: Book["sections"]): { text: string; spans: TextSpan[] } {
  const spans: TextSpan[] = [];
  let text = "";
  for (const section of sections) {
    text += `${text ? "\n\n" : ""}${"#".repeat(section.level)} ${section.title}\n\n`;
    spans.push({ textStart: text.length, charCount: section.text.length });
    text += section.text;
  }
  return { text, spans };
}

export function readSpan(text: string, { textStart, charCount }: TextSpan): string {
  return text.slice(textStart, textStart + charCount);
}

export function chunkBook<Section extends TextSpan & { heading: string }>(text: string, sections: readonly Section[]) {
  const chunks = sections.flatMap((section, sectionIndex) =>
    chunkText(readSpan(text, section)).map((chunk, order) => ({ sectionIndex, text: chunk, order })),
  );
  return { sections, chunks };
}
