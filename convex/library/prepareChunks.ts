import { chunkDocument, embeddingInput, type Section } from "./chunker";
import { DocumentKind } from "./document";
import { stripTimeMarkers } from "./youtube";

export type PreparedChunk = {
  sectionIndex: number;
  order: number;
  text: string;
  startSeconds: number | undefined;
};

export type PreparedText = { sections: Section[]; chunks: PreparedChunk[] };

export function prepareChunks(kind: DocumentKind, text: string): PreparedText {
  const sections = chunkDocument(text);
  const chunks = sections.flatMap((section, sectionIndex) =>
    section.chunks.map((raw, order) => ({
      sectionIndex,
      order,
      ...(kind === DocumentKind.YouTube ? stripTimeMarkers(raw) : { text: raw, startSeconds: undefined }),
    })),
  );
  let lastStart: number | undefined;
  for (const chunk of chunks) {
    chunk.startSeconds ??= lastStart;
    lastStart = chunk.startSeconds;
  }
  return { sections, chunks };
}

export type ChunkToInsert<S extends string> = {
  sectionId: S;
  text: string;
  order: number;
  startSeconds?: number;
  embedding: number[];
};

export function embeddingInputs(title: string, prepared: PreparedText): string[] {
  return prepared.chunks.map((chunk) =>
    embeddingInput(title, prepared.sections[chunk.sectionIndex]?.heading ?? "", chunk.text),
  );
}

export function chunkBatches<S extends string>(
  prepared: PreparedText,
  sectionIds: readonly S[],
  vectors: readonly number[][],
  batchSize: number,
): ChunkToInsert<S>[][] {
  const items = prepared.chunks.map((chunk, index): ChunkToInsert<S> => {
    const sectionId = sectionIds[chunk.sectionIndex];
    const embedding = vectors[index];
    if (!sectionId || !embedding) throw new Error("A Chunk has no Section or no vector.");
    return {
      sectionId,
      text: chunk.text,
      order: chunk.order,
      embedding,
      ...(chunk.startSeconds === undefined ? {} : { startSeconds: chunk.startSeconds }),
    };
  });
  const batches: ChunkToInsert<S>[][] = [];
  for (let start = 0; start < items.length; start += batchSize) batches.push(items.slice(start, start + batchSize));
  return batches;
}
