import { v } from "convex/values";

export const MEDIA_CONFIG = {
  maxAudioSeconds: 30 * 60,
  maxAttempts: 3,
  leaseMs: 20 * 60 * 1000,
  maxActiveJobsPerUser: 10,
  maxClaimScan: 5,
  monthlyLimitUsd: 5,
  priceUsdPerAudioMinute: 0.006,
  maxTextChars: 200_000,
  maxTitleChars: 500,
  maxErrorChars: 500,
  maxParts: 60,
  maxBodyBytes: 1_000_000,
  usageEventsReadLimit: 2000,
} as const;

export const MediaJobStatus = {
  Queued: "queued",
  Claimed: "claimed",
  Done: "done",
  Failed: "failed",
} as const;

export type MediaJobStatus = (typeof MediaJobStatus)[keyof typeof MediaJobStatus];

export const mediaJobStatusValidator = v.union(
  v.literal(MediaJobStatus.Queued),
  v.literal(MediaJobStatus.Claimed),
  v.literal(MediaJobStatus.Done),
  v.literal(MediaJobStatus.Failed),
);

export type ClaimedJob = {
  jobId: string;
  attempt: number;
  url: string;
  maxAudioSeconds: number;
  leaseSeconds: number;
};

export function sttCostUsd(audioSeconds: number): number {
  return (audioSeconds / 60) * MEDIA_CONFIG.priceUsdPerAudioMinute;
}

export function maxJobCostUsd(): number {
  return sttCostUsd(MEDIA_CONFIG.maxAudioSeconds);
}

export function wouldExceedMonthlyLimit(spentThisMonthUsd: number): boolean {
  return spentThisMonthUsd + maxJobCostUsd() > MEDIA_CONFIG.monthlyLimitUsd;
}

export function monthlyLimitError(spentUsd: number): string {
  return `The monthly speech-to-text spend limit of $${MEDIA_CONFIG.monthlyLimitUsd.toFixed(2)} is reached ($${spentUsd.toFixed(4)} spent). Try again next month.`;
}

export function attemptsError(): string {
  return `The worker did not finish the job in ${MEDIA_CONFIG.maxAttempts} attempts.`;
}

export function mediaQueueFullError(): string {
  return `You have ${MEDIA_CONFIG.maxActiveJobsPerUser} media jobs waiting. Retry when some finish.`;
}
