/** The embedding call to OpenRouter. See docs/adr/0001-hand-built-rag-pipeline.md. */

export const EMBEDDING_CONFIG = {
  model: "openai/text-embedding-3-small",
  dimensions: 1536,
  /** The count of texts in one request. */
  batchSize: 64,
  url: "https://openrouter.ai/api/v1/embeddings",
  timeoutMs: 60_000,
  /**
   * The OpenRouter price of the model, in US dollars for 1 million input tokens.
   * The app uses it only when OpenRouter sends no cost.
   */
  priceUsdPerMillionTokens: 0.02,
} as const;

type EmbeddingResponse = {
  data?: { index: number; embedding: number[] }[];
  usage?: { prompt_tokens?: number; total_tokens?: number; cost?: number };
  error?: { message?: string };
};

/** The token count and the cost of one or more embedding calls. */
export type EmbeddingUsage = {
  tokens: number;
  costUsd: number;
  /** True when one or more calls sent no cost or a cost of 0, so the app calculated it from the price. */
  costIsEstimate: boolean;
  requests: number;
  durationMs: number;
};

export type EmbeddingResult = { vectors: number[][]; usage: EmbeddingUsage };

/** Reads the OpenRouter key from the Convex environment. */
export function openRouterKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set in Convex.");
  return key;
}

/**
 * Gets one vector for each text. It sends the texts in batches of `batchSize`.
 * It also returns the token count, the cost, and the time of all the calls.
 */
export async function embedTexts(
  texts: string[],
  apiKey: string = openRouterKey()
): Promise<EmbeddingResult> {
  const started = Date.now();
  const vectors: number[][] = [];
  const usage: EmbeddingUsage = {
    tokens: 0,
    costUsd: 0,
    costIsEstimate: false,
    requests: 0,
    durationMs: 0,
  };
  for (let start = 0; start < texts.length; start += EMBEDDING_CONFIG.batchSize) {
    const batch = texts.slice(start, start + EMBEDDING_CONFIG.batchSize);
    const result = await embedBatch(batch, apiKey);
    vectors.push(...result.vectors);
    usage.tokens += result.tokens;
    usage.requests += 1;
    // OpenRouter sends a cost of 0 for very small calls, so the app calculates it.
    if (result.cost === undefined || (result.cost === 0 && result.tokens > 0)) {
      usage.costIsEstimate = true;
      usage.costUsd += estimateCostUsd(result.tokens);
    } else {
      usage.costUsd += result.cost;
    }
  }
  usage.durationMs = Date.now() - started;
  return { vectors, usage };
}

/** Calculates the cost of a token count from the model price. */
export function estimateCostUsd(tokens: number): number {
  return (tokens / 1_000_000) * EMBEDDING_CONFIG.priceUsdPerMillionTokens;
}

async function embedBatch(
  texts: string[],
  apiKey: string
): Promise<{ vectors: number[][]; tokens: number; cost?: number }> {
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
  return {
    vectors,
    tokens: body.usage?.prompt_tokens ?? body.usage?.total_tokens ?? 0,
    cost: typeof body.usage?.cost === "number" ? body.usage.cost : undefined,
  };
}
