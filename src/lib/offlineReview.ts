import { z } from "zod";
import type { Id } from "../../convex/_generated/dataModel";
import { MAX_REPLAY_REVIEWS } from "../../convex/review/replayLimits";
import { toSource } from "../../convex/review/source";
import type { Grade } from "../../convex/review/validators";
import type { ReviewQueue } from "./review";

export const MAX_PENDING_REVIEWS = 500;
export const FLUSH_BATCH_SIZE = MAX_REPLAY_REVIEWS;
export const GRADE_TIMEOUT_MS = 8000;

export const OfflineMessage = {
  Full: `This device holds ${MAX_PENDING_REVIEWS} Reviews that wait to be sent. Connect to the internet to send them`,
} as const;

export type PendingReview = { cardId: Id<"cards">; grade: Grade; reviewedAt: number };

export type ReviewStore = Pick<Storage, "getItem" | "setItem">;

const isCardId = (value: string): value is Id<"cards"> => value.length > 0;
const isFactId = (value: string): value is Id<"facts"> => value.length > 0;

const pendingSchema = z.array(
  z.object({
    cardId: z.string().refine(isCardId),
    grade: z.enum(["again", "hard", "good", "easy"]),
    reviewedAt: z.number(),
  }),
);

const queueCardSchema = z.object({
  cardId: z.string().refine(isCardId),
  factId: z.string().refine(isFactId),
  prompt: z.string(),
  answer: z.string(),
  tags: z.array(z.string()),
  multipleChoice: z
    .object({
      choices: z.array(z.string()),
      answerIndex: z.number(),
      explanation: z.string().optional(),
    })
    .optional(),
  source: z
    .object({
      kind: z.enum(["book", "website", "youtube", "other"]),
      title: z.string(),
      url: z.string().optional(),
      location: z.string().optional(),
    })
    .transform(toSource)
    .optional(),
});

const cacheSchema = z.object({
  queue: z.object({ newCards: z.array(queueCardSchema), dueCards: z.array(queueCardSchema) }),
});

export type QueueCache = z.infer<typeof cacheSchema>;

const pendingKey = (userId: string) => `mentat.review.pending.${userId}`;
const cacheKey = (userId: string) => `mentat.review.cache.${userId}`;

function readJson(store: ReviewStore, key: string): unknown {
  try {
    const text = store.getItem(key);
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
}

function writeJson(store: ReviewStore, key: string, value: unknown): void {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
}

export function loadPending(store: ReviewStore, userId: string): PendingReview[] {
  const parsed = pendingSchema.safeParse(readJson(store, pendingKey(userId)));
  return parsed.success ? parsed.data.slice(0, MAX_PENDING_REVIEWS) : [];
}

export function savePending(store: ReviewStore, userId: string, pending: readonly PendingReview[]): void {
  writeJson(store, pendingKey(userId), pending);
}

export function loadCache(store: ReviewStore, userId: string): QueueCache | null {
  const parsed = cacheSchema.safeParse(readJson(store, cacheKey(userId)));
  return parsed.success ? parsed.data : null;
}

export function saveCache(store: ReviewStore, userId: string, cache: QueueCache): void {
  writeJson(store, cacheKey(userId), cache);
}

export function addPending(pending: readonly PendingReview[], review: PendingReview): PendingReview[] | null {
  return pending.length >= MAX_PENDING_REVIEWS ? null : [...pending, review];
}

export function withoutPending(queue: ReviewQueue, pending: readonly PendingReview[]): ReviewQueue {
  const graded = new Set<string>(pending.map((review) => review.cardId));
  return {
    newCards: queue.newCards.filter((card) => !graded.has(card.cardId)),
    dueCards: queue.dueCards.filter((card) => !graded.has(card.cardId)),
  };
}

export type SendReviews = (reviews: PendingReview[]) => Promise<unknown>;

export async function flushPending(pending: readonly PendingReview[], send: SendReviews): Promise<PendingReview[]> {
  let rest = [...pending];
  while (rest.length > 0) {
    try {
      await send(rest.slice(0, FLUSH_BATCH_SIZE));
    } catch {
      return rest;
    }
    rest = rest.slice(FLUSH_BATCH_SIZE);
  }
  return rest;
}

export type GradeOutcome = "sent" | "timeout";

export async function gradeOrTimeout(
  send: () => Promise<unknown>,
  timeoutMs = GRADE_TIMEOUT_MS,
): Promise<GradeOutcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<GradeOutcome>((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  try {
    return await Promise.race([send().then((): GradeOutcome => "sent"), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
