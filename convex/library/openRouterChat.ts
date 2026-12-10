import { z } from "zod";
import { addModelUsage, type ModelGroup } from "../wideEvent";
import { nowMs } from "../lib/time";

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
  choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1),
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
    (inputTokens * model.priceUsdPerMillionInputTokens + outputTokens * model.priceUsdPerMillionOutputTokens) /
    1_000_000
  );
}

/** A byte-level tokenizer makes at most one token from one byte of UTF-8 text. The cost limits use this bound. */
export const MAX_TOKENS_PER_BYTE = 1;

const encoder = new TextEncoder();

export function utf8Length(text: string): number {
  return encoder.encode(text).length;
}

export function cutToBytes(text: string, maxBytes: number): string {
  const bytes = encoder.encode(text);
  if (bytes.length <= maxBytes) return text;
  return new TextDecoder().decode(bytes.slice(0, maxBytes)).replace(/�$/, "");
}

/**
 * Puts untrusted text in a block `<name>…</name>` of at most `maxBytes` bytes of text.
 * It removes the tags of all `blockNames` from the text, so that the text cannot close its block.
 */
export function dataBlock(name: string, text: string, maxBytes: number, blockNames: readonly string[]): string {
  const pattern = new RegExp(`</?(${blockNames.join("|")})>`, "gi");
  return `<${name}>\n${cutToBytes(text, maxBytes).replace(pattern, "")}\n</${name}>`;
}

export type DataBlockSpec = { name: string; maxBytes: number };

/** The tokens that a provider can add to a request: the role markers and the answer schema. */
export const REQUEST_OVERHEAD_TOKENS = 1000;

export function dataBlocks(
  blocks: readonly (DataBlockSpec & { text: string })[],
  blockNames: readonly string[],
): string {
  return blocks.map((block) => dataBlock(block.name, block.text, block.maxBytes, blockNames)).join("\n\n");
}

/** The highest input token count of a system prompt and a user message made with `dataBlocks`. */
export function maxInputTokens(systemPrompt: string, blocks: readonly DataBlockSpec[]): number {
  const frames = blocks.reduce(
    (sum, block) => sum + block.maxBytes + utf8Length(`<${block.name}>\n\n</${block.name}>`),
    0,
  );
  const separators = 2 * Math.max(0, blocks.length - 1);
  return (utf8Length(systemPrompt) + frames + separators) * MAX_TOKENS_PER_BYTE + REQUEST_OVERHEAD_TOKENS;
}

export async function callChatModel(
  request: ChatRequest,
  apiKey: string,
): Promise<{ content: string; usage: ChatUsage }> {
  const started = nowMs();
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
    const message = z.object({ error: z.object({ message: z.string() }) }).safeParse(json);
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
    durationMs: nowMs() - started,
  };
  addModelUsage(request.group, { model: request.model.model, ...usage });
  return { content: body.data.choices[0].message.content ?? "", usage };
}
