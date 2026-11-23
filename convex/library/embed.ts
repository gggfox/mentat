/** The embedding call to OpenRouter. See docs/adr/0001-hand-built-rag-pipeline.md. */

export const EMBEDDING_CONFIG = {
  model: "openai/text-embedding-3-small",
  dimensions: 1536,
  /** The count of texts in one request. */
  batchSize: 64,
  url: "https://openrouter.ai/api/v1/embeddings",
  timeoutMs: 60_000,
} as const;

type EmbeddingResponse = {
  data?: { index: number; embedding: number[] }[];
  error?: { message?: string };
};

/** Reads the OpenRouter key from the Convex environment. */
export function openRouterKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set in Convex.");
  return key;
}

/** Gets one vector for each text. It sends the texts in batches of `batchSize`. */
export async function embedTexts(
  texts: string[],
  apiKey: string = openRouterKey()
): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let start = 0; start < texts.length; start += EMBEDDING_CONFIG.batchSize) {
    const batch = texts.slice(start, start + EMBEDDING_CONFIG.batchSize);
    vectors.push(...(await embedBatch(batch, apiKey)));
  }
  return vectors;
}

async function embedBatch(texts: string[], apiKey: string): Promise<number[][]> {
  const response = await fetch(EMBEDDING_CONFIG.url, {
    method: "POST",
    signal: AbortSignal.timeout(EMBEDDING_CONFIG.timeoutMs),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: EMBEDDING_CONFIG.model,
      input: texts,
      dimensions: EMBEDDING_CONFIG.dimensions,
    }),
  });

  const body = (await response.json().catch(() => ({}))) as EmbeddingResponse;
  if (!response.ok || !body.data) {
    const cause = body.error?.message ?? `HTTP status ${response.status}`;
    throw new Error(`The embedding call failed: ${cause}`);
  }
  if (body.data.length !== texts.length) {
    throw new Error(
      `The embedding call sent ${body.data.length} vectors for ${texts.length} texts.`
    );
  }

  const vectors = [...body.data]
    .sort((a, b) => a.index - b.index)
    .map((item) => item.embedding);
  for (const vector of vectors) {
    if (vector.length !== EMBEDDING_CONFIG.dimensions) {
      throw new Error(
        `The embedding call sent a vector with ${vector.length} dimensions.`
      );
    }
  }
  return vectors;
}
