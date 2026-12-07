import { DIAGRAM_TITLE, parseMentatFileLink } from "../../convex/library/editorFile";

export type DiagramLink = { alt: string; storageId: string; markdown: string };

const DIAGRAM_LINK = /!\[([^\]]*)\]\((mentat-file:[^\s)]+)\s+"excalidraw"\)/g;

/** Finds the Excalidraw diagram links in Markdown, in order. */
export function findDiagrams(markdown: string): DiagramLink[] {
  return [...markdown.matchAll(DIAGRAM_LINK)].flatMap((match) => {
    const storageId = parseMentatFileLink(match[2]);
    return storageId ? [{ alt: match[1], storageId, markdown: match[0] }] : [];
  });
}

export function diagramMarkdown(alt: string, src: string): string {
  const cleanAlt = alt.replace(/[[\]\n]/g, " ").trim() || "Diagram";
  return `![${cleanAlt}](${src} "${DIAGRAM_TITLE}")`;
}

/** Adds a diagram link as a new paragraph at the end of the Markdown. */
export function appendDiagram(markdown: string, link: string): string {
  const text = markdown.trimEnd();
  return text ? `${text}\n\n${link}\n` : `${link}\n`;
}

/** Replaces the first copy of a diagram link with a new link. */
export function replaceDiagram(markdown: string, old: DiagramLink, link: string): string {
  const index = markdown.indexOf(old.markdown);
  if (index < 0) return appendDiagram(markdown, link);
  return markdown.slice(0, index) + link + markdown.slice(index + old.markdown.length);
}
