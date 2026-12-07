import { z } from "zod";
import { addModelUsage, type ModelGroup } from "../wideEvent";

export const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";

export type ChatModel = {
  model: string;
  priceUsdPerMillionInputTokens: number;
  priceUsdPerMillionOutputTokens: number;
  /** Leave it out for a model that does not accept a temperature, for example Claude 5.5. */
  temperature?: number;
};

export type ChatUsage = {
  tokens: number;
  costUsd: number;
  costIsEstimate: boolean;
  durationMs: number;
};

export type ChatMessage = { role: "system" | "user"; content: string };

export type ChatRequest = {
  model: ChatModel;
  messages: ChatMessage[];
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  timeoutMs: number;
  group: ModelGroup;
  label: string;
};

const responseSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string().nullish() }) }))
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
      total_tokens: z.number().optional(),
      cost: z.number().nullish(),
    })
    .optional(),
});

export function estimateCostUsd(model: ChatModel, inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens * model.priceUsdPerMillionInputTokens +
      outputTokens * model.priceUsdPerMillionOutputTokens) /
    1_000_000
  );
}

/** Removes the tags of the data blocks, so that untrusted text cannot close its block. */
export function stripDataBlockTags(text: string, maxLength: number, names: readonly string[]): string {
  const pattern = new RegExp(`</?(${names.join("|")})>`, "gi");
  return text.slice(0, maxLength).replace(pattern, "");
}

/**
 * Sends one chat request with a JSON schema answer to OpenRouter. It returns the raw answer and the usage.
 * The caller records the usage before it parses the answer, because a bad answer also costs money.
 */
export async function callChatModel(
  request: ChatRequest,
  apiKey: string
): Promise<{ content: string; usage: ChatUsage }> {
  const started = Date.now();
  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: "POST",
    signal: AbortSignal.timeout(request.timeoutMs),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: request.model.model,
      messages: request.messages,
      response_format: {
        type: "json_schema",
        json_schema: { name: request.schemaName, strict: true, schema: request.schema },
      },
      provider: { require_parameters: true },
      max_tokens: request.maxOutputTokens,
      temperature: request.model.temperature,
    }),
  });

  const json: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = z
      .object({ error: z.object({ message: z.string() }) })
      .safeParse(json);
    const cause = message.success ? message.data.error.message : `HTTP status ${response.status}`;
    throw new Error(`The ${request.label} call failed: ${cause}`);
  }
  const body = responseSchema.safeParse(json);
  if (!body.success) throw new Error(`The ${request.label} call sent an unknown answer.`);

  const inputTokens = body.data.usage?.prompt_tokens ?? 0;
  const outputTokens = body.data.usage?.completion_tokens ?? 0;
  const cost = body.data.usage?.cost;
  const costIsEstimate = typeof cost !== "number";
  const usage: ChatUsage = {
    tokens: body.data.usage?.total_tokens ?? inputTokens + outputTokens,
    costUsd: costIsEstimate ? estimateCostUsd(request.model, inputTokens, outputTokens) : cost,
    costIsEstimate,
    durationMs: Date.now() - started,
  };
  addModelUsage(request.group, { model: request.model.model, ...usage });
  return { content: body.data.choices[0].message.content ?? "", usage };
}
