import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { createFact } from "./facts";
import { ErrorMessage, getRole, requireAdmin, Role } from "./lib";
import { openRouterKey } from "./library/embed";
import { callChatModel, type ChatUsage } from "./library/openRouterChat";
import { callTagModel, parseTagSelection } from "./library/selectTags";
import { REVIEW_USAGE_KINDS, UsageKind } from "./library/usage";
import { FactType } from "./review/fact";
import {
  budgetDayStart,
  MAX_BUDGET_EVENTS,
  MAX_FLAG_REASON_LENGTH,
  MAX_PROPOSALS_PER_DOCUMENT,
  MAX_RUNNING_RUNS,
  MAX_RUNS_PER_DOCUMENT,
  ProposalStatus,
  REVIEW_DAILY_BUDGET_USD,
  RunStatus,
  STALE_RUN_MS,
} from "./review/proposalRules";
import {
  buildProposalMessages,
  FACT_TAG_MODEL,
  maxRunCostUsd,
  parseProposals,
  PROPOSAL_CONFIG,
  PROPOSAL_MODEL,
  PROPOSAL_SCHEMA,
  type ParsedProposal,
} from "./review/proposals";
import { getDocumentTags, listUserTags } from "./tags";
import { enrich, recordError, safeMessage, withWideEvent } from "./wideEvent";

const DAY_MS = 24 * 60 * 60_000;

/**
 * The review LLM cost of the budget day of `now`: the recorded usage events and the
 * reservations of the runs that did not finish.
 */
export async function reviewSpendUsd(ctx: QueryCtx, userId: string, now: number): Promise<number> {
  const dayStart = budgetDayStart(now);
  const events = await ctx.db
    .query("usageEvents")
    .withIndex("by_userId", (q) => q.eq("userId", userId).gte("_creationTime", dayStart))
    .take(MAX_BUDGET_EVENTS);
  if (events.length >= MAX_BUDGET_EVENTS) return REVIEW_DAILY_BUDGET_USD;
  const recorded = events
    .filter((event) => REVIEW_USAGE_KINDS.includes(event.kind))
    .reduce((sum, event) => sum + event.costUsd, 0);
  const running = await ctx.db
    .query("factProposalRuns")
    .withIndex("by_userId_and_status", (q) =>
      q.eq("userId", userId).eq("status", RunStatus.Running).gte("_creationTime", dayStart)
    )
    .take(MAX_RUNNING_RUNS);
  if (running.length >= MAX_RUNNING_RUNS) return REVIEW_DAILY_BUDGET_USD;
  return recorded + running.reduce((sum, run) => sum + run.reservedUsd, 0);
}

async function budgetView(ctx: QueryCtx, userId: string, now: number) {
  const spentUsd = await reviewSpendUsd(ctx, userId, now);
  return {
    spentUsd,
    limitUsd: REVIEW_DAILY_BUDGET_USD,
    canRun: spentUsd + maxRunCostUsd() <= REVIEW_DAILY_BUDGET_USD,
    resetsAt: budgetDayStart(now) + DAY_MS,
  };
}

async function getOwnDocument(ctx: QueryCtx, userId: string, id: Id<"documents">) {
  const document = await ctx.db.get(id);
  if (document?.userId !== userId) throw new Error(ErrorMessage.DocumentNotFound);
  return document;
}

async function documentProposals(ctx: QueryCtx, documentId: Id<"documents">, status?: ProposalStatus) {
  return await ctx.db
    .query("factProposals")
    .withIndex("by_documentId_and_status", (q) =>
      status ? q.eq("documentId", documentId).eq("status", status) : q.eq("documentId", documentId)
    )
    .take(MAX_PROPOSALS_PER_DOCUMENT);
}

async function documentRuns(ctx: QueryCtx, documentId: Id<"documents">) {
  return await ctx.db
    .query("factProposalRuns")
    .withIndex("by_documentId", (q) => q.eq("documentId", documentId))
    .order("desc")
    .take(MAX_RUNS_PER_DOCUMENT);
}

function isActive(run: Doc<"factProposalRuns">, now: number): boolean {
  return run.status === RunStatus.Running && now - run._creationTime < STALE_RUN_MS;
}

/** Gets the open Fact proposals of a Document, its newest run, and the daily review budget. */
export const forDocument = query({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) => {
    const userId = await requireAdmin(ctx);
    await getOwnDocument(ctx, userId, documentId);
    const now = Date.now();
    const [newest] = await documentRuns(ctx, documentId);
    const proposals = await documentProposals(ctx, documentId, ProposalStatus.Open);
    return {
      proposals: proposals.map((proposal) => ({
        _id: proposal._id,
        front: proposal.front,
        back: proposal.back,
        quote: proposal.quote,
        quoteFound: proposal.quoteFound,
        tags: proposal.tags,
      })),
      run: newest
        ? { status: newest.status, active: isActive(newest, now), error: newest.error }
        : null,
      budget: await budgetView(ctx, userId, now),
    };
  },
});

/**
 * Starts one LLM run that proposes at most four Facts from a Document. A second call is "ask for more".
 * It reserves the highest cost of the run first, so that two runs cannot go past the daily budget together.
 */
export const make = mutation({
  args: { documentId: v.id("documents") },
  handler: async (ctx, { documentId }) =>
    withWideEvent({ kind: "mutation", function: "factProposals:make", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const document = await getOwnDocument(ctx, userId, documentId);
      enrich({ document: { id: documentId } });
      if (!document.textFileId) throw new Error(ErrorMessage.DocumentHasNoText);

      const now = Date.now();
      const runs = await documentRuns(ctx, documentId);
      if (runs.some((run) => isActive(run, now))) throw new Error(ErrorMessage.ProposalRunInProgress);
      if (runs.length >= MAX_RUNS_PER_DOCUMENT) throw new Error(ErrorMessage.TooManyProposalRuns);
      const proposals = await documentProposals(ctx, documentId);
      if (proposals.length >= MAX_PROPOSALS_PER_DOCUMENT) throw new Error(ErrorMessage.TooManyProposals);

      const reservedUsd = maxRunCostUsd();
      const spentUsd = await reviewSpendUsd(ctx, userId, now);
      enrich({ proposal_run: { budget_spent_usd: spentUsd } });
      if (spentUsd + reservedUsd > REVIEW_DAILY_BUDGET_USD) {
        throw new Error(ErrorMessage.ReviewBudgetUsedUp);
      }

      const runId = await ctx.db.insert("factProposalRuns", {
        userId,
        documentId,
        status: RunStatus.Running,
        reservedUsd,
      });
      enrich({ proposal_run: { id: runId } });
      await ctx.scheduler.runAfter(0, internal.factProposals.generate, { runId });
      return runId;
    }),
});

/** Gets what a run needs. It returns null when the run is not running, the Document has no text, or the owner is not an admin. */
export const getForRun = internalQuery({
  args: { runId: v.id("factProposalRuns") },
  handler: async (ctx, { runId }) => {
    const run = await ctx.db.get(runId);
    if (run?.status !== RunStatus.Running) return null;
    const document = await ctx.db.get(run.documentId);
    if (!document?.textFileId) return null;
    if ((await getRole(ctx, run.userId)) !== Role.Admin) return null;
    const [earlier, documentTags, userTags] = await Promise.all([
      documentProposals(ctx, run.documentId),
      getDocumentTags(ctx, run.documentId),
      listUserTags(ctx, run.userId),
    ]);
    return {
      userId: run.userId,
      documentId: run.documentId,
      title: document.title ?? document.url,
      textFileId: document.textFileId,
      earlierFronts: earlier.map((proposal) => proposal.front),
      documentTags: documentTags.map((tag) => tag.name),
      userTags: userTags.map((tag) => tag.name),
    };
  },
});

const usageValidator = v.object({
  kind: v.union(v.literal(UsageKind.FactProposals), v.literal(UsageKind.FactTagging)),
  model: v.string(),
  tokens: v.number(),
  costUsd: v.number(),
  costIsEstimate: v.boolean(),
  durationMs: v.number(),
});

type RunUsage = typeof usageValidator.type;

const proposalValidator = v.object({
  front: v.string(),
  back: v.string(),
  quote: v.string(),
  quoteFound: v.boolean(),
});

type TagSource = "document" | "llm" | "none";

function toRunUsage(kind: RunUsage["kind"], model: string, usage: ChatUsage): RunUsage {
  return { kind, model, ...usage };
}

/**
 * Calls the LLM for one run and saves the result. It records the usage of each call, also when a later step fails.
 * The Fact proposals get the Document Tags. When the Document has no Tags, the LLM selects 1 to 5 Tags.
 */
export const generate = internalAction({
  args: { runId: v.id("factProposalRuns") },
  handler: async (ctx, { runId }) =>
    withWideEvent({ kind: "action", function: "factProposals:generate" }, async () => {
      enrich({ proposal_run: { id: runId } });
      const usages: RunUsage[] = [];
      let proposals: ParsedProposal[] = [];
      let tags: string[] = [];
      let tagSource: TagSource = "none";
      let error: string | undefined;
      try {
        const input = await ctx.runQuery(internal.factProposals.getForRun, { runId });
        if (!input) throw new Error("The run stopped: the Document has no text or the user is not an admin.");
        enrich({ user: { id: input.userId }, document: { id: input.documentId } });
        const blob = await ctx.storage.get(input.textFileId);
        if (!blob) throw new Error(ErrorMessage.DocumentHasNoText);
        const text = await blob.text();
        const apiKey = openRouterKey();

        const answer = await callChatModel(
          {
            model: PROPOSAL_MODEL,
            messages: buildProposalMessages({ title: input.title, text, earlierFronts: input.earlierFronts }),
            schemaName: "fact_proposals",
            schema: PROPOSAL_SCHEMA,
            maxOutputTokens: PROPOSAL_CONFIG.maxOutputTokens,
            timeoutMs: PROPOSAL_CONFIG.timeoutMs,
            group: "proposals",
            label: "Fact proposal",
          },
          apiKey
        );
        usages.push(toRunUsage(UsageKind.FactProposals, PROPOSAL_MODEL.model, answer.usage));
        proposals = parseProposals(answer.content, text, input.earlierFronts);

        if (input.documentTags.length > 0) {
          tags = input.documentTags;
          tagSource = "document";
        } else if (proposals.length > 0) {
          try {
            const tagAnswer = await callTagModel(
              {
                title: input.title,
                text: proposals.map((proposal) => `${proposal.front}\n${proposal.back}`).join("\n\n"),
                existingTags: input.userTags,
              },
              apiKey,
              FACT_TAG_MODEL
            );
            usages.push(toRunUsage(UsageKind.FactTagging, FACT_TAG_MODEL.model, tagAnswer.usage));
            tags = parseTagSelection(tagAnswer.content);
            tagSource = "llm";
          } catch (thrown) {
            recordError(thrown);
          }
        }
      } catch (thrown) {
        recordError(thrown);
        error = safeMessage(thrown instanceof Error ? thrown.message : String(thrown));
        proposals = [];
      }
      enrich({
        proposal_run: {
          proposal_count: proposals.length,
          quote_missing_count: proposals.filter((proposal) => !proposal.quoteFound).length,
          tag_source: tagSource,
        },
      });
      await ctx.runMutation(internal.factProposals.finishRun, { runId, usages, proposals, tags, error });
    }),
});

/** Records the usage of a run, saves its Fact proposals, and ends the run. It saves no proposals for a deleted Document. */
export const finishRun = internalMutation({
  args: {
    runId: v.id("factProposalRuns"),
    usages: v.array(usageValidator),
    proposals: v.array(proposalValidator),
    tags: v.array(v.string()),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { runId, usages, proposals, tags, error }) => {
    const run = await ctx.db.get(runId);
    if (!run) return;
    for (const usage of usages) {
      await ctx.db.insert("usageEvents", {
        userId: run.userId,
        kind: usage.kind,
        documentId: run.documentId,
        model: usage.model,
        tokens: usage.tokens,
        costUsd: usage.costUsd,
        costIsEstimate: usage.costIsEstimate,
        requests: 1,
        embedMs: usage.durationMs,
        totalMs: usage.durationMs,
        chunkCount: 0,
      });
    }
    if (run.status !== RunStatus.Running) return;

    const document = await ctx.db.get(run.documentId);
    if (document && !error) {
      const room = MAX_PROPOSALS_PER_DOCUMENT - (await documentProposals(ctx, run.documentId)).length;
      for (const proposal of proposals.slice(0, Math.max(0, room))) {
        await ctx.db.insert("factProposals", {
          userId: run.userId,
          documentId: run.documentId,
          runId,
          ...proposal,
          tags,
          status: ProposalStatus.Open,
        });
      }
    }
    await ctx.db.patch(runId, {
      status: error ? RunStatus.Failed : RunStatus.Done,
      error,
    });
  },
});

async function getOpenProposal(ctx: MutationCtx, userId: string, id: Id<"factProposals">) {
  const proposal = await ctx.db.get(id);
  if (proposal?.userId !== userId) throw new Error(ErrorMessage.ProposalNotFound);
  if (proposal.status !== ProposalStatus.Open) throw new Error(ErrorMessage.ProposalNotOpen);
  return proposal;
}

/** Makes a Basic Fact from a Fact proposal, with the edits of the user. The proposal keeps the LLM text for evals. */
export const accept = mutation({
  args: {
    id: v.id("factProposals"),
    front: v.string(),
    back: v.string(),
    tags: v.array(v.string()),
  },
  handler: async (ctx, { id, front, back, tags }) =>
    withWideEvent({ kind: "mutation", function: "factProposals:accept", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const proposal = await getOpenProposal(ctx, userId, id);
      const factId = await createFact(ctx, userId, {
        type: FactType.Basic,
        front,
        back,
        tags,
        documentId: proposal.documentId,
        quote: proposal.quote || undefined,
      });
      await ctx.db.patch(id, { status: ProposalStatus.Accepted, factId });
      return factId;
    }),
});

/** Closes a Fact proposal that the user does not want. */
export const reject = mutation({
  args: { id: v.id("factProposals") },
  handler: async (ctx, { id }) =>
    withWideEvent({ kind: "mutation", function: "factProposals:reject", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      await getOpenProposal(ctx, userId, id);
      await ctx.db.patch(id, { status: ProposalStatus.Rejected });
    }),
});

/** Flags a wrong Fact proposal, for example a hallucination. The proposal stays with the reason for a later eval set. */
export const flag = mutation({
  args: { id: v.id("factProposals"), reason: v.string() },
  handler: async (ctx, { id, reason }) =>
    withWideEvent({ kind: "mutation", function: "factProposals:flag", auth: ctx.auth }, async () => {
      const userId = await requireAdmin(ctx);
      const flagReason = reason.trim();
      if (!flagReason) throw new Error(ErrorMessage.FlagReasonRequired);
      if (flagReason.length > MAX_FLAG_REASON_LENGTH) throw new Error(ErrorMessage.FlagReasonTooLong);
      await getOpenProposal(ctx, userId, id);
      await ctx.db.patch(id, { status: ProposalStatus.Flagged, flagReason });
    }),
});

/**
 * Deletes the Fact proposals and the ended runs of a deleted Document.
 * Flagged proposals stay for the eval set. A running run stays, so that it can record its usage.
 */
export async function deleteDocumentProposals(ctx: MutationCtx, documentId: Id<"documents">) {
  for (const proposal of await documentProposals(ctx, documentId)) {
    if (proposal.status !== ProposalStatus.Flagged) await ctx.db.delete(proposal._id);
  }
  for (const run of await documentRuns(ctx, documentId)) {
    if (run.status !== RunStatus.Running) await ctx.db.delete(run._id);
  }
}
