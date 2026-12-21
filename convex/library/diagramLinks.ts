import { DIAGRAM_TITLE, parseMentatFileLink } from "./editorFile";

export type DiagramLink = { alt: string; storageId: string; markdown: string };

const DIAGRAM_LINK = /!\[([^\]]*)\]\((mentat-file:[^\s)]+)\s+"excalidraw"\)/g;

export function findDiagrams(markdown: string): DiagramLink[] {
  return [...markdown.matchAll(DIAGRAM_LINK)].flatMap(([markdown, alt = "", src = ""]) => {
    const storageId = parseMentatFileLink(src);
    return storageId ? [{ alt, storageId, markdown }] : [];
  });
}

export function diagramMarkdown(alt: string, src: string): string {
  const cleanAlt = alt.replace(/[[\]\n]/g, " ").trim() || "Diagram";
  return `![${cleanAlt}](${src} "${DIAGRAM_TITLE}")`;
}

export function appendDiagram(markdown: string, link: string): string {
  const text = markdown.trimEnd();
  return text ? `${text}\n\n${link}\n` : `${link}\n`;
}

export function replaceDiagram(markdown: string, old: DiagramLink, link: string): string {
  const index = markdown.indexOf(old.markdown);
  if (index < 0) return appendDiagram(markdown, link);
  return markdown.slice(0, index) + link + markdown.slice(index + old.markdown.length);
}
