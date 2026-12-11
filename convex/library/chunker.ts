export const CHUNKER_CONFIG = {
  targetTokens: 400,
  /** The part of a Chunk that the chunker repeats at the start of the next Chunk. */
  overlapRatio: 0.15,
  charsPerToken: 4,
} as const;

export type ChunkerConfig = {
  targetTokens: number;
  overlapRatio: number;
  charsPerToken: number;
};

export type Section = {
  /** The heading text without the "#" marks. Text before the first heading has an empty heading. */
  heading: string;
  /** The order of the Section in the Document, from 0. */
  order: number;
  chunks: string[];
};

const HEADING_LINE = /^#{1,6}\s+(.*)$/;
const SENTENCE_END = /(?<=[.!?])\s+/;

export function countTokens(text: string, config: ChunkerConfig = CHUNKER_CONFIG): number {
  return Math.ceil(text.length / config.charsPerToken);
}

/** Divides a full Document text into Sections, each with its Chunks. Empty Sections are removed. */
export function chunkDocument(text: string, config: ChunkerConfig = CHUNKER_CONFIG): Section[] {
  const sections: Section[] = [];
  for (const raw of splitSections(text)) {
    const chunks = chunkText(raw.body, config);
    if (chunks.length === 0) continue;
    sections.push({ heading: raw.heading, order: sections.length, chunks });
  }
  return sections;
}

export function splitSections(text: string): { heading: string; body: string }[] {
  const sections: { heading: string; body: string }[] = [];
  let heading = "";
  let lines: string[] = [];

  const close = () => {
    const body = lines.join("\n").trim();
    if (body) sections.push({ heading, body });
  };

  for (const line of text.split("\n")) {
    const match = HEADING_LINE.exec(line.trim());
    if (match) {
      close();
      heading = match[1].trim();
      lines = [];
    } else {
      lines.push(line);
    }
  }
  close();
  return sections;
}

/**
 * Divides the text of one Section into Chunks of approximately `targetTokens`.
 * Each Chunk after the first starts with the last pieces of the Chunk before it.
 */
export function chunkText(text: string, config: ChunkerConfig = CHUNKER_CONFIG): string[] {
  const pieces = splitPieces(text, config);
  const overlapTokens = Math.floor(config.targetTokens * config.overlapRatio);
  const chunks: string[] = [];
  let current: string[] = [];
  let currentTokens = 0;
  let carried = 0;

  for (const piece of pieces) {
    const tokens = countTokens(piece, config);
    if (current.length > carried && currentTokens + tokens > config.targetTokens) {
      chunks.push(joinPieces(current));
      current = overlapTail(current, overlapTokens, config);
      currentTokens = current.reduce((sum, p) => sum + countTokens(p, config), 0);
      carried = current.length;
      while (current.length > 0 && currentTokens + tokens > config.targetTokens) {
        const head = current.shift();
        if (head === undefined) break;
        currentTokens -= countTokens(head, config);
        carried -= 1;
      }
    }
    current.push(piece);
    currentTokens += tokens;
  }
  if (current.length > carried) chunks.push(joinPieces(current));
  return chunks;
}

function splitPieces(text: string, config: ChunkerConfig): string[] {
  const maxChars = config.targetTokens * config.charsPerToken;
  const pieces: string[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    const clean = paragraph.trim();
    if (!clean) continue;
    if (clean.length <= maxChars) {
      pieces.push(clean);
      continue;
    }
    for (const sentence of clean.split(SENTENCE_END)) {
      const s = sentence.trim();
      if (!s) continue;
      for (let i = 0; i < s.length; i += maxChars) {
        pieces.push(s.slice(i, i + maxChars));
      }
    }
  }
  return pieces;
}

function overlapTail(pieces: string[], overlapTokens: number, config: ChunkerConfig): string[] {
  const tail: string[] = [];
  let tokens = 0;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const next = countTokens(pieces[i], config);
    if (tokens + next > overlapTokens) break;
    tail.unshift(pieces[i]);
    tokens += next;
  }
  return tail;
}

function joinPieces(pieces: string[]): string {
  return pieces.join("\n\n");
}

/**
 * Makes the text that goes to the embedding model.
 * It starts with the Document title and the Section heading, so a Chunk keeps its context.
 */
export function embeddingInput(documentTitle: string, sectionHeading: string, chunkText: string): string {
  return [documentTitle, sectionHeading, chunkText]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n");
}
