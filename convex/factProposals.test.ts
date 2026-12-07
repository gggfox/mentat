// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { ErrorMessage, Role } from "./lib";
import { DocumentStatus } from "./library/document";
import { UsageKind } from "./library/usage";
import {
  MAX_PROPOSALS_PER_RUN,
  ProposalStatus,
  REVIEW_DAILY_BUDGET_USD,
  RunStatus,
} from "./review/proposalRules";
import { FACT_TAG_MODEL, maxRunCostUsd, PROPOSAL_MODEL } from "./review/proposals";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const MEMBER = "member-user";
const TEXT =
  "Paxos is a consensus protocol. A quorum is a majority of the nodes. Raft elects one leader for each term. A log entry is committed when a quorum stores it. Leases make reads faster.";

type ChatRequest = { model: string; messages: { role: string; content: string }[] };
let requests: ChatRequest[] = [];
let proposalAnswer = "";
let tagAnswer = '{"tags":["consensus"]}';

function fact(front: string, quote = "A quorum is a majority of the nodes.") {
  return { front, back: `Answer to ${front}`, quote };
}

function answerWith(facts: ReturnType<typeof fact>[]) {
  return JSON.stringify({ facts });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  requests = [];
  proposalAnswer = answerWith([fact("What is a quorum?")]);
  tagAnswer = '{"tags":["consensus"]}';
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const request = JSON.parse(init.body as string) as ChatRequest;
      requests.push(request);
      const isProposal = request.model === PROPOSAL_MODEL.model;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: isProposal ? proposalAnswer : tagAnswer } }],
          usage: {
            prompt_tokens: 1000,
            completion_tokens: 100,
            total_tokens: 1100,
            cost: isProposal ? 0.01 : 0.001,
          },
        })
      );
    })
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
  });
  return { t, admin: t.withIdentity({ subject: ADMIN }), member: t.withIdentity({ subject: MEMBER }) };
}

type Test = Awaited<ReturnType<typeof setup>>["t"];

async function insertDocument(t: Test, url = "https://example.com/raft"): Promise<Id<"documents">> {
  return await t.run(async (ctx) => {
    const textFileId = await ctx.storage.store(new Blob([TEXT]));
    return await ctx.db.insert("documents", {
      userId: ADMIN,
      url,
      cleanUrl: url,
      title: "Consensus",
      kind: "webPage",
      status: DocumentStatus.Ready,
      textFileId,
    });
  });
}

async function addSpend(t: Test, costUsd: number, kind: UsageKind = UsageKind.FactProposals) {
  await t.run((ctx) =>
    ctx.db.insert("usageEvents", {
      userId: ADMIN,
      kind,
      model: "m",
      tokens: 1,
      costUsd,
      costIsEstimate: false,
      requests: 1,
      embedMs: 0,
      totalMs: 0,
      chunkCount: 0,
    })
  );
}

async function makeAndRun(t: Test, admin: Awaited<ReturnType<typeof setup>>["admin"], documentId: Id<"documents">) {
  const runId = await admin.mutation(api.factProposals.make, { documentId });
  await t.action(internal.factProposals.generate, { runId });
  return runId;
}

const usageEvents = (t: Test) => t.run((ctx) => ctx.db.query("usageEvents").collect());

describe("factProposals.make", () => {
  it("refuses a member, because the LLM costs money", async () => {
    const { t, member } = await setup();
    const documentId = await insertDocument(t);
    await expect(member.mutation(api.factProposals.make, { documentId })).rejects.toThrow(
      ErrorMessage.NotAuthorized
    );
  });

  it("saves at most four proposals of one run and records a Usage event", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    proposalAnswer = answerWith(["one", "two", "three", "four", "five", "six"].map((n) => fact(`Q ${n}?`)));

    await makeAndRun(t, admin, documentId);

    const view = await admin.query(api.factProposals.forDocument, { documentId });
    expect(view.proposals).toHaveLength(MAX_PROPOSALS_PER_RUN);
    expect(view.run).toEqual(expect.objectContaining({ status: RunStatus.Done, active: false }));
    expect(requests[0].model).toBe(PROPOSAL_MODEL.model);
    expect(requests[0]).not.toHaveProperty("temperature");
    expect(await usageEvents(t)).toContainEqual(
      expect.objectContaining({ kind: UsageKind.FactProposals, documentId, costUsd: 0.01 })
    );
  });

  it("marks a Quote that is not in the Document", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    proposalAnswer = answerWith([fact("Real?"), fact("Made up?", "Paxos was invented in 2020.")]);

    await makeAndRun(t, admin, documentId);

    const { proposals } = await admin.query(api.factProposals.forDocument, { documentId });
    expect(proposals.map((p) => [p.front, p.quoteFound])).toEqual([
      ["Real?", true],
      ["Made up?", false],
    ]);
  });

  it("copies the Document Tags and does not call the Tag LLM", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    await admin.mutation(api.documents.setTags, { id: documentId, tags: ["distributed systems", "raft"] });

    await makeAndRun(t, admin, documentId);

    const { proposals } = await admin.query(api.factProposals.forDocument, { documentId });
    expect(proposals[0].tags).toEqual(["distributed systems", "raft"]);
    expect(requests.map((r) => r.model)).toEqual([PROPOSAL_MODEL.model]);
    expect((await usageEvents(t)).map((e) => e.kind)).toEqual([UsageKind.FactProposals]);
  });

  it("asks the Tag LLM when the Document has no Tags", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    tagAnswer = '{"tags":["consensus","raft"]}';

    await makeAndRun(t, admin, documentId);

    const { proposals } = await admin.query(api.factProposals.forDocument, { documentId });
    expect(proposals[0].tags).toEqual(["consensus", "raft"]);
    expect(requests.map((r) => r.model)).toEqual([PROPOSAL_MODEL.model, FACT_TAG_MODEL.model]);
    expect((await usageEvents(t)).map((e) => e.kind)).toEqual([
      UsageKind.FactProposals,
      UsageKind.FactTagging,
    ]);
  });

  it.each([
    ["not JSON", "Here are your facts: ..."],
    ["the wrong shape", '{"cards":[{"q":"x"}]}'],
    ["a field of the wrong type", '{"facts":[{"front":1,"back":"b","quote":"q"}]}'],
  ])("fails the run on an answer that is %s, but records its cost", async (_name, answer) => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    proposalAnswer = answer;

    await makeAndRun(t, admin, documentId);

    const view = await admin.query(api.factProposals.forDocument, { documentId });
    expect(view.proposals).toEqual([]);
    expect(view.run?.status).toBe(RunStatus.Failed);
    expect(view.run?.error).toMatch(/JSON|schema/);
    expect((await usageEvents(t)).map((e) => e.kind)).toEqual([UsageKind.FactProposals]);
  });

  it("asks for more without the earlier proposals", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    await makeAndRun(t, admin, documentId);
    proposalAnswer = answerWith([fact("What is a quorum?"), fact("Who leads a Raft term?")]);

    await makeAndRun(t, admin, documentId);

    expect(requests.at(-2)?.messages[1].content).toContain("<earlier_facts>\n- What is a quorum?\n</earlier_facts>");
    const { proposals } = await admin.query(api.factProposals.forDocument, { documentId });
    expect(proposals.map((p) => p.front)).toEqual(["What is a quorum?", "Who leads a Raft term?"]);
  });

  it("refuses a second run while the first one runs", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    await admin.mutation(api.factProposals.make, { documentId });
    await expect(admin.mutation(api.factProposals.make, { documentId })).rejects.toThrow(
      ErrorMessage.ProposalRunInProgress
    );
  });
});

describe("the daily review budget", () => {
  it(`stops review LLM work at $${REVIEW_DAILY_BUDGET_USD} a day`, async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    await addSpend(t, REVIEW_DAILY_BUDGET_USD - maxRunCostUsd() / 2);

    await expect(admin.mutation(api.factProposals.make, { documentId })).rejects.toThrow(
      ErrorMessage.ReviewBudgetUsedUp
    );
    const { budget } = await admin.query(api.factProposals.forDocument, { documentId });
    expect(budget.canRun).toBe(false);
    expect(budget.resetsAt).toBe(Date.parse("2026-12-08T00:00:00Z"));
    expect(requests).toEqual([]);
  });

  it("counts only review work of the current UTC day", async () => {
    vi.setSystemTime(new Date("2026-12-06T23:59:00Z"));
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    await addSpend(t, REVIEW_DAILY_BUDGET_USD);
    vi.setSystemTime(new Date("2026-12-07T12:00:00Z"));
    await addSpend(t, 5, UsageKind.Tagging);
    await addSpend(t, 5, UsageKind.Indexing);

    await expect(admin.mutation(api.factProposals.make, { documentId })).resolves.toBeDefined();
  });

  it("counts the reservation of a running run, so two runs cannot pass the limit together", async () => {
    const { t, admin } = await setup();
    const first = await insertDocument(t, "https://example.com/1");
    const second = await insertDocument(t, "https://example.com/2");
    await addSpend(t, REVIEW_DAILY_BUDGET_USD - maxRunCostUsd() * 1.5);

    await admin.mutation(api.factProposals.make, { documentId: first });
    await expect(admin.mutation(api.factProposals.make, { documentId: second })).rejects.toThrow(
      ErrorMessage.ReviewBudgetUsedUp
    );
  });

  it("frees the reservation when the run ends and counts the real cost", async () => {
    const { t, admin } = await setup();
    const documentId = await insertDocument(t);
    await makeAndRun(t, admin, documentId);

    const { budget } = await admin.query(api.factProposals.forDocument, { documentId });
    expect(budget.spentUsd).toBeCloseTo(0.011);
  });
});

describe("accept, reject and flag", () => {
  async function oneProposal() {
    const context = await setup();
    const documentId = await insertDocument(context.t);
    await makeAndRun(context.t, context.admin, documentId);
    const { proposals } = await context.admin.query(api.factProposals.forDocument, { documentId });
    return { ...context, documentId, proposal: proposals[0] };
  }

  it("makes a Fact with the edits, the Document, the Quote, and the Tags", async () => {
    const { t, admin, documentId, proposal } = await oneProposal();

    const factId = await admin.mutation(api.factProposals.accept, {
      id: proposal._id,
      front: "Edited front",
      back: "Edited back",
      tags: proposal.tags,
    });

    const fact = await t.run((ctx) => ctx.db.get(factId));
    expect(fact).toEqual(
      expect.objectContaining({ front: "Edited front", back: "Edited back", documentId, quote: proposal.quote })
    );
    const stored = await t.run((ctx) => ctx.db.get(proposal._id));
    expect(stored).toEqual(
      expect.objectContaining({ status: ProposalStatus.Accepted, factId, front: "What is a quorum?" })
    );
    expect(await t.run((ctx) => ctx.db.query("cards").collect())).toHaveLength(1);
    await expect(
      admin.mutation(api.factProposals.accept, { id: proposal._id, front: "a", back: "b", tags: ["x"] })
    ).rejects.toThrow(ErrorMessage.ProposalNotOpen);
  });

  it("keeps a Flagged proposal with its reason, also after the Document is deleted", async () => {
    const { t, admin, documentId, proposal } = await oneProposal();
    await expect(admin.mutation(api.factProposals.flag, { id: proposal._id, reason: "  " })).rejects.toThrow(
      ErrorMessage.FlagReasonRequired
    );

    await admin.mutation(api.factProposals.flag, { id: proposal._id, reason: "Hallucination" });
    await admin.mutation(api.documents.remove, { id: documentId });

    const stored = await t.run((ctx) => ctx.db.get(proposal._id));
    expect(stored).toEqual(expect.objectContaining({ status: ProposalStatus.Flagged, flagReason: "Hallucination" }));
    expect(await t.run((ctx) => ctx.db.query("factProposalRuns").collect())).toEqual([]);
  });

  it("closes a rejected proposal and makes no Fact", async () => {
    const { t, admin, documentId, proposal } = await oneProposal();
    await admin.mutation(api.factProposals.reject, { id: proposal._id });
    expect((await admin.query(api.factProposals.forDocument, { documentId })).proposals).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("facts").collect())).toEqual([]);
  });
});
