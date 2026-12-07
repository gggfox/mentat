export type Inline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "italic"; text: string }
  | { type: "code"; text: string }
  | { type: "break" };

export type Block =
  | { type: "paragraph"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] };

const INLINE = /\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`/g;
const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

export function parseInline(text: string): Inline[] {
  const result: Inline[] = [];
  const lines = text.split("\n");
  lines.forEach((line, index) => {
    if (index > 0) result.push({ type: "break" });
    let last = 0;
    for (const match of line.matchAll(INLINE)) {
      if (match.index > last) {
        result.push({ type: "text", text: line.slice(last, match.index) });
      }
      if (match[1] !== undefined) result.push({ type: "bold", text: match[1] });
      else if (match[2] !== undefined) result.push({ type: "italic", text: match[2] });
      else result.push({ type: "code", text: match[3] });
      last = match.index + match[0].length;
    }
    if (last < line.length) result.push({ type: "text", text: line.slice(last) });
  });
  return result;
}

/** Parses a small part of Markdown: paragraphs, lists, bold, italic and code. */
export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of source.trim().split(/\n\s*\n/)) {
    const lines = chunk.split("\n");
    const bullets = lines.map((line) => BULLET.exec(line));
    const numbers = lines.map((line) => NUMBERED.exec(line));
    if (bullets.every(Boolean)) {
      blocks.push({
        type: "list",
        ordered: false,
        items: bullets.map((m) => parseInline(m![1])),
      });
    } else if (numbers.every(Boolean)) {
      blocks.push({
        type: "list",
        ordered: true,
        items: numbers.map((m) => parseInline(m![1])),
      });
    } else if (chunk.trim()) {
      blocks.push({ type: "paragraph", content: parseInline(chunk) });
    }
  }
  return blocks;
}
