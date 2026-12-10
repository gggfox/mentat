import { v } from "convex/values";

export const MAX_PROPOSALS_PER_RUN = 4;
export const MAX_PROPOSALS_PER_DOCUMENT = 40;
export const MAX_RUNS_PER_DOCUMENT = 20;
export const REVIEW_DAILY_BUDGET_USD = 1;
export const STALE_RUN_MS = 10 * 60_000;
export const MAX_FLAG_REASON_LENGTH = 500;
export const MAX_BUDGET_EVENTS = 2000;
export const MAX_RUNNING_RUNS = 50;

export function budgetDayStart(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export const ProposalStatus = {
  Open: "open",
  Accepted: "accepted",
  Rejected: "rejected",
  Flagged: "flagged",
} as const;

export type ProposalStatus = (typeof ProposalStatus)[keyof typeof ProposalStatus];

export const proposalStatusValidator = v.union(
  v.literal(ProposalStatus.Open),
  v.literal(ProposalStatus.Accepted),
  v.literal(ProposalStatus.Rejected),
  v.literal(ProposalStatus.Flagged),
);

export const RunStatus = {
  Running: "running",
  Done: "done",
  Failed: "failed",
} as const;

export type RunStatus = (typeof RunStatus)[keyof typeof RunStatus];

export const runStatusValidator = v.union(
  v.literal(RunStatus.Running),
  v.literal(RunStatus.Done),
  v.literal(RunStatus.Failed),
);
