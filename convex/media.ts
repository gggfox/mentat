import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { finishExtractionFor } from "./documents";
import { nowMs, utcMonthStart } from "./lib/time";
import { DocumentStatus } from "./library/document";
import {
  attemptsError,
  type ClaimedJob,
  MEDIA_CONFIG,
  MediaJobStatus,
  monthlyLimitError,
  sttCostUsd,
  wouldExceedMonthlyLimit,
} from "./library/media";
import { UsageKind } from "./library/usage";
import { enrich } from "./wideEvent";

export type EnqueueResult =
  | { status: "queued"; jobId: Id<"mediaJobs"> }
  | { status: "existing"; jobId: Id<"mediaJobs"> }
  | { status: "limit" }
  | { status: "notPending" };

export type ClaimResult = { job: ClaimedJob | null };
export type FinishResult = { status: "completed" | "failed" | "duplicate" | "stale" };

export const enqueue = internalMutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }): Promise<EnqueueResult> => {
    const document = await ctx.db.get(documentId);
    if (document?.status !== DocumentStatus.Pending) return { status: "notPending" };
    const jobs = await ctx.db
      .query("mediaJobs")
      .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
      .take(MEDIA_CONFIG.maxAttempts + 1);
    const active = jobs.find((job) => isActive(job));
    if (active) return { status: "existing", jobId: active._id };
    if ((await countActiveJobs(ctx, document.userId)) >= MEDIA_CONFIG.maxActiveJobsPerUser) return { status: "limit" };
    const jobId = await ctx.db.insert("mediaJobs", {
      userId: document.userId,
      documentId,
      status: MediaJobStatus.Queued,
      attempt: 0,
      leaseUntil: 0,
    });
    return { status: "queued", jobId };
  },
});

/**
 * Gives the next job to the worker, with a lease. A job with an expired lease comes back.
 * It fails a job that has no attempts left, a job of a deleted Document, and a job over the monthly cost limit.
 */
export const claim = internalMutation({
  args: {},
  handler: async (ctx): Promise<ClaimResult> => {
    const now = nowMs();
    let expiredCount = 0;
    for (let scanned = 0; scanned < MEDIA_CONFIG.maxClaimScan; scanned++) {
      const job = await nextJob(ctx, now);
      if (!job) break;
      if (job.status === MediaJobStatus.Claimed) expiredCount++;
      if (job.attempt >= MEDIA_CONFIG.maxAttempts) {
        await failJob(ctx, job, attemptsError());
        continue;
      }
      const document = await ctx.db.get(job.documentId);
      if (document?.status !== DocumentStatus.Pending) {
        await failJob(ctx, job, "The Document is gone or is not pending.");
        continue;
      }
      const spentUsd = await monthSpentUsd(ctx, job.userId, now);
      if (wouldExceedMonthlyLimit(spentUsd)) {
        enrich({ media_job: { outcome: "refused_limit", month_spent_usd: spentUsd, expired_count: expiredCount } });
        await failJob(ctx, job, monthlyLimitError(spentUsd));
        continue;
      }
      const attempt = job.attempt + 1;
      await ctx.db.patch(job._id, {
        status: MediaJobStatus.Claimed,
        attempt,
        leaseUntil: now + MEDIA_CONFIG.leaseMs,
      });
      enrich({ media_job: { outcome: "claimed", attempt, month_spent_usd: spentUsd, expired_count: expiredCount } });
      return {
        job: {
          jobId: job._id,
          attempt,
          url: document.cleanUrl,
          maxAudioSeconds: MEDIA_CONFIG.maxAudioSeconds,
          leaseSeconds: MEDIA_CONFIG.leaseMs / 1000,
        },
      };
    }
    enrich({ media_job: { outcome: "idle", expired_count: expiredCount } });
    return { job: null };
  },
});

/**
 * Saves the transcript of a job. A repeat call with the same attempt changes nothing.
 * The cost comes from the audio seconds, not from the worker.
 */
export const complete = internalMutation({
  args: {
    jobId: v.string(),
    attempt: v.number(),
    title: v.string(),
    textFileId: v.id("_storage"),
    audioSeconds: v.number(),
    parts: v.number(),
    model: v.string(),
    sttMs: v.number(),
    totalMs: v.number(),
  },
  handler: async (ctx, args): Promise<FinishResult> => {
    const job = await findJob(ctx, args.jobId);
    const state = jobState(job, args.attempt);
    if (state !== "current" || !job) {
      await ctx.storage.delete(args.textFileId);
      enrich({ media_job: { outcome: "stale" } });
      return { status: state === "done" ? "duplicate" : "stale" };
    }
    const costUsd = sttCostUsd(args.audioSeconds);
    await ctx.db.patch(job._id, { status: MediaJobStatus.Done, leaseUntil: 0, audioSeconds: args.audioSeconds });
    await ctx.db.insert("usageEvents", {
      userId: job.userId,
      kind: UsageKind.Stt,
      documentId: job.documentId,
      model: args.model,
      tokens: 0,
      costUsd,
      costIsEstimate: true,
      requests: args.parts,
      embedMs: args.sttMs,
      totalMs: args.totalMs,
      chunkCount: 0,
    });
    enrich({
      media_job: { outcome: "completed", attempt: args.attempt, audio_seconds: args.audioSeconds, cost_usd: costUsd },
    });
    await finishExtractionFor(ctx, { documentId: job.documentId, title: args.title, textFileId: args.textFileId });
    return { status: "completed" };
  },
});

export const fail = internalMutation({
  args: { jobId: v.string(), attempt: v.number(), error: v.string() },
  handler: async (ctx, { jobId, attempt, error }): Promise<FinishResult> => {
    const job = await findJob(ctx, jobId);
    const state = jobState(job, attempt);
    if (state !== "current" || !job) {
      enrich({ media_job: { outcome: "stale" } });
      return { status: state === "failed" ? "duplicate" : "stale" };
    }
    await failJob(ctx, job, error);
    enrich({ media_job: { outcome: "failed", attempt } });
    return { status: "failed" };
  },
});

export async function deleteMediaJobs(ctx: MutationCtx, documentId: Id<"documents">): Promise<void> {
  const jobs = await ctx.db
    .query("mediaJobs")
    .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
    .take(MEDIA_CONFIG.maxAttempts + 1);
  for (const job of jobs) await ctx.db.delete(job._id);
}

function isActive(job: Doc<"mediaJobs">): boolean {
  return job.status === MediaJobStatus.Queued || job.status === MediaJobStatus.Claimed;
}

async function countActiveJobs(ctx: MutationCtx, userId: string): Promise<number> {
  let count = 0;
  for (const status of [MediaJobStatus.Queued, MediaJobStatus.Claimed]) {
    const jobs = await ctx.db
      .query("mediaJobs")
      .withIndex("by_userId_and_status", (q) => q.eq("userId", userId).eq("status", status))
      .take(MEDIA_CONFIG.maxActiveJobsPerUser);
    count += jobs.length;
  }
  return count;
}

async function nextJob(ctx: MutationCtx, now: number): Promise<Doc<"mediaJobs"> | null> {
  const queued = await ctx.db
    .query("mediaJobs")
    .withIndex("by_status_and_leaseUntil", (q) => q.eq("status", MediaJobStatus.Queued))
    .first();
  if (queued) return queued;
  const oldest = await ctx.db
    .query("mediaJobs")
    .withIndex("by_status_and_leaseUntil", (q) => q.eq("status", MediaJobStatus.Claimed))
    .first();
  return oldest && oldest.leaseUntil < now ? oldest : null;
}

async function monthSpentUsd(ctx: MutationCtx, userId: string, now: number): Promise<number> {
  const events = await ctx.db
    .query("usageEvents")
    .withIndex("by_userId_and_kind", (q) =>
      q.eq("userId", userId).eq("kind", UsageKind.Stt).gte("_creationTime", utcMonthStart(now)),
    )
    .take(MEDIA_CONFIG.usageEventsReadLimit);
  return events.reduce((sum, event) => sum + event.costUsd, 0);
}

async function findJob(ctx: MutationCtx, id: string): Promise<Doc<"mediaJobs"> | null> {
  const jobId = ctx.db.normalizeId("mediaJobs", id);
  return jobId ? await ctx.db.get(jobId) : null;
}

function jobState(job: Doc<"mediaJobs"> | null, attempt: number): "current" | "done" | "failed" | "stale" {
  if (!job || job.attempt !== attempt) return "stale";
  if (job.status === MediaJobStatus.Claimed) return "current";
  if (job.status === MediaJobStatus.Done) return "done";
  if (job.status === MediaJobStatus.Failed) return "failed";
  return "stale";
}

async function failJob(ctx: MutationCtx, job: Doc<"mediaJobs">, error: string): Promise<void> {
  await ctx.db.patch(job._id, { status: MediaJobStatus.Failed, leaseUntil: 0, error });
  const document = await ctx.db.get(job.documentId);
  if (document?.status === DocumentStatus.Pending) {
    await ctx.db.patch(document._id, { status: DocumentStatus.Failed, error });
  }
}
