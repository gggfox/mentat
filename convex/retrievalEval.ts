import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalQuery } from "./_generated/server";
import { searchLibrary } from "./chunks";
import { getRole, Role } from "./lib";
import { CHUNKER_CONFIG } from "./library/chunker";
import { cleanUrl } from "./library/cleanUrl";
import { DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import {
  RETRIEVAL_EVAL_MAX_QUESTION_LENGTH,
  RETRIEVAL_EVAL_MAX_QUESTIONS,
  RETRIEVAL_EVAL_TOP_K,
  rankOfDocument,
  type RetrievalCaseResult,
  type RetrievalEvalSummary,
  summarizeRetrievalEval,
} from "./library/retrievalEval";

const MAX_COUNTED_DOCUMENTS = 2000;

type ExpectedDocuments = { readyDocumentCount: number; documentIds: (Id<"documents"> | null)[] };

export type RetrievalEvalRun = {
  settings: {
    embeddingModel: string;
    dimensions: number;
    chunkerTargetTokens: number;
    chunkerOverlapRatio: number;
    topK: number;
    readyDocumentCount: number;
  };
  summary: RetrievalEvalSummary;
  cases: RetrievalCaseResult[];
};

export const resolveExpected = internalQuery({
  args: { userId: v.string(), urls: v.array(v.string()) },
  handler: async (ctx, { userId, urls }): Promise<ExpectedDocuments | null> => {
    if ((await getRole(ctx, userId)) !== Role.Admin) return null;
    const documents = (
      await ctx.db
        .query("documents")
        .withIndex("by_userId", (q) => q.eq("userId", userId))
        .take(MAX_COUNTED_DOCUMENTS)
    ).filter((document) => document.status === DocumentStatus.Ready);
    const byUrl = new Map(documents.map((document) => [document.cleanUrl, document._id]));
    return {
      readyDocumentCount: documents.length,
      documentIds: urls.map((url) => {
        const key = cleanUrl(url);
        return (key ? byUrl.get(key) : undefined) ?? null;
      }),
    };
  },
});

export const run = internalAction({
  args: {
    userId: v.string(),
    questions: v.array(v.object({ question: v.string(), expectedUrl: v.string() })),
  },
  handler: async (ctx, { userId, questions }): Promise<RetrievalEvalRun> => {
    if (questions.length < 1 || questions.length > RETRIEVAL_EVAL_MAX_QUESTIONS) {
      throw new Error(`The count of questions is a whole number from 1 to ${RETRIEVAL_EVAL_MAX_QUESTIONS}.`);
    }
    if (questions.some((item) => item.question.length > RETRIEVAL_EVAL_MAX_QUESTION_LENGTH)) {
      throw new Error(`A question has more than ${RETRIEVAL_EVAL_MAX_QUESTION_LENGTH} characters.`);
    }
    const expected: ExpectedDocuments | null = await ctx.runQuery(internal.retrievalEval.resolveExpected, {
      userId,
      urls: questions.map((item) => item.expectedUrl),
    });
    if (!expected) throw new Error("The user is not an admin.");

    const cases: RetrievalCaseResult[] = [];
    for (const [index, item] of questions.entries()) {
      const expectedId: Id<"documents"> | null = expected.documentIds[index] ?? null;
      const base = { question: item.question, expectedUrl: item.expectedUrl };
      if (!expectedId) {
        cases.push({ ...base, rank: null, failed: true });
        continue;
      }
      try {
        const results = await searchLibrary(ctx, userId, item.question, RETRIEVAL_EVAL_TOP_K);
        cases.push({
          ...base,
          rank: rankOfDocument(
            results.map((result) => result.documentId),
            expectedId,
          ),
          failed: false,
        });
      } catch {
        cases.push({ ...base, rank: null, failed: true });
      }
    }
    return {
      settings: {
        embeddingModel: EMBEDDING_CONFIG.model,
        dimensions: EMBEDDING_CONFIG.dimensions,
        chunkerTargetTokens: CHUNKER_CONFIG.targetTokens,
        chunkerOverlapRatio: CHUNKER_CONFIG.overlapRatio,
        topK: RETRIEVAL_EVAL_TOP_K,
        readyDocumentCount: expected.readyDocumentCount,
      },
      summary: summarizeRetrievalEval(cases),
      cases,
    };
  },
});
