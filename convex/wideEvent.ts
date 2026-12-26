import { AsyncLocalStorage } from "node:async_hooks";
import type { Auth } from "convex/server";
import { ErrorMessage } from "./lib";
import { isoNow, nowMs } from "./lib/time";

export type Kind = "mutation" | "action" | "http";
export type Outcome = "success" | "client_error" | "error";
export type ModelGroup = "embedding" | "tagging" | "proposals";

export type ModelUsage = {
  model: string;
  calls: number;
  tokens: number;
  cost_usd: number;
  cost_is_estimate: boolean;
  duration_ms: number;
};

export type Enrichment = {
  user?: { id: string };
  document?: {
    id: string;
    kind: string;
    duplicate: boolean;
    rejected: string;
    failed: boolean;
    text_chars: number;
    section_count: number;
    chunk_count: number;
    page_count: number;
    from_page: number;
    to_page: number;
    offset: number;
    tag_count: number;
  };
  refresh_run?: { enabled: boolean; limit: number; due_count: number };
  rebuild_run?: { rebuilt: number; skipped: number; failed: number; limit: number };
  archive_cleanup?: {
    batch: number;
    deleted_count: number;
    deleted_rows: number;
    batch_size: number;
    batch_limit: number;
    scheduled_next: boolean;
  };
  link_queue_reset?: { reset_count: number; batch_size: number };
  refresh?: { outcome: "unchanged" | "changed" | "failed" | "skipped"; fetch_ms: number };
  ocr?: {
    outcome: "success" | "refused_limit" | "error";
    pages: number;
    chars: number;
    duration_ms: number;
    cost_usd: number;
    model: string;
  };
  media_job?: {
    outcome: "claimed" | "idle" | "completed" | "failed" | "stale" | "refused_limit";
    attempt: number;
    audio_seconds: number;
    cost_usd: number;
    month_spent_usd: number;
    expired_count: number;
  };
  search?: {
    limit: number;
    tag_filter_count: number;
    word_match_count: number;
    result_count: number;
    top_score: number;
  };
  book?: {
    pack_bytes: number;
    picture_count: number;
    uploaded_count: number;
    uploaded_bytes: number;
    figure_count: number;
  };
  figure?: { id: string; size: number };
  editor_file?: { size: number; user_bytes: number; rejected: string };
  interest_profile?: { tag_count: number; returned_count: number; limit: number };
  tag_merge?: { document_count: number; fact_count: number };
  proposal_run?: {
    id: string;
    proposal_count: number;
    quote_missing_count: number;
    tag_source: "document" | "llm" | "none";
    budget_spent_usd: number;
  };
  http?: { method: string; route: string; status_code: number };
  mcp?: { rpc_method: string; tool: string; auth: "access_token" | "oauth" };
  oauth?: { endpoint: string; grant_type: string; client_id: string; error: string };
  email?: { kind: "password_reset"; sent: boolean; provider_id: string; error_name: string };
  skipped?: string;
};

type PartialEnrichment = {
  [K in keyof Enrichment]?: Enrichment[K] extends object | undefined
    ? Partial<NonNullable<Enrichment[K]>>
    : Enrichment[K];
};

type ErrorFields = { type: string; message: string };

export type WideEvent = Enrichment & {
  wide_event: 1;
  service: "mentat-convex";
  timestamp: string;
  request_id: string;
  kind: Kind;
  function: string;
  outcome: Outcome;
  duration_ms: number;
  embedding?: ModelUsage;
  tagging?: ModelUsage;
  proposals?: ModelUsage;
  error?: ErrorFields;
};

type Draft = Enrichment & {
  embedding?: ModelUsage;
  tagging?: ModelUsage;
  proposals?: ModelUsage;
  error?: ErrorFields;
};

const MESSAGE_LIMIT = 500;

const current = new AsyncLocalStorage<Draft>();

const isGroup = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function enrich(fields: PartialEnrichment): void {
  const draft = current.getStore();
  if (!draft) return;
  for (const [key, value] of Object.entries(fields)) {
    const before: unknown = (draft as Record<string, unknown>)[key];
    (draft as Record<string, unknown>)[key] = isGroup(before) && isGroup(value) ? { ...before, ...value } : value;
  }
}

export function addModelUsage(
  group: ModelGroup,
  usage: { model: string; tokens: number; costUsd: number; costIsEstimate: boolean; durationMs: number },
): void {
  const draft = current.getStore();
  if (!draft) return;
  const before = draft[group];
  draft[group] = {
    model: usage.model,
    calls: (before?.calls ?? 0) + 1,
    tokens: (before?.tokens ?? 0) + usage.tokens,
    cost_usd: (before?.cost_usd ?? 0) + usage.costUsd,
    cost_is_estimate: (before?.cost_is_estimate ?? false) || usage.costIsEstimate,
    duration_ms: (before?.duration_ms ?? 0) + usage.durationMs,
  };
}

export function safeMessage(message: string): string {
  return message
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/[0-9a-fA-F]{16,}/g, "[redacted]")
    .slice(0, MESSAGE_LIMIT);
}

function errorFields(thrown: unknown): ErrorFields {
  return thrown instanceof Error
    ? { type: thrown.name, message: safeMessage(thrown.message) }
    : { type: typeof thrown, message: safeMessage(String(thrown)) };
}

export function recordError(thrown: unknown): void {
  const draft = current.getStore();
  if (draft) draft.error = errorFields(thrown);
}

export function outcomeOfError(thrown: unknown): Outcome {
  return thrown instanceof Error && (Object.values(ErrorMessage) as string[]).includes(thrown.message)
    ? "client_error"
    : "error";
}

export function outcomeOfStatus(status: number): Outcome {
  if (status >= 500) return "error";
  return status >= 400 ? "client_error" : "success";
}

function emit(event: WideEvent): void {
  try {
    const line = JSON.stringify(event);
    if (event.outcome === "error") console.error(line);
    else console.info(line);
  } catch {}
}

export type Unit = { kind: Kind; function: string; auth?: Auth };

export async function withWideEvent<T>(unit: Unit, run: () => Promise<T>, judge?: (result: T) => Outcome): Promise<T> {
  const draft: Draft = {};
  const timestamp = isoNow();
  const started = nowMs();
  let outcome: Outcome = "success";
  return await current.run(draft, async () => {
    try {
      const identity = await unit.auth?.getUserIdentity();
      if (identity) draft.user = { id: identity.subject };
      const result = await run();
      if (judge) outcome = judge(result);
      if (outcome === "success" && draft.error) outcome = "error";
      return result;
    } catch (thrown) {
      outcome = outcomeOfError(thrown);
      draft.error = errorFields(thrown);
      throw thrown;
    } finally {
      emit({
        wide_event: 1,
        service: "mentat-convex",
        timestamp,
        request_id: crypto.randomUUID(),
        kind: unit.kind,
        function: unit.function,
        outcome,
        duration_ms: nowMs() - started,
        ...draft,
      });
    }
  });
}
