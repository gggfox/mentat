import { v } from "convex/values";

/** The most Fact proposals that one run makes. "Ask for more" makes a new run. */
export const MAX_PROPOSALS_PER_RUN = 4;
/** The most Fact proposals that one Document can have, in all states. */
export const MAX_PROPOSALS_PER_DOCUMENT = 40;
export const MAX_RUNS_PER_DOCUMENT = 20;
/** The daily limit for all review LLM work, in US dollars. A day starts at 00:00 UTC. */
export const REVIEW_DAILY_BUDGET_USD = 1;
/** After this time, a run that did not finish no longer blocks a new run of its Document. */
export const STALE_RUN_MS = 10 * 60_000;
export const MAX_FLAG_REASON_LENGTH = 500;
/** The budget check reads at most this many usage events of one day. More events count as a used-up budget. */
export const MAX_BUDGET_EVENTS = 2000;
export const MAX_RUNNING_RUNS = 50;

/** The start of the budget day of `now`, at 00:00 UTC. */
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
  v.literal(ProposalStatus.Flagged)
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
  v.literal(RunStatus.Failed)
);
