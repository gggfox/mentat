import type { SearchResult } from "../../convex/chunks";
import { errorMessage } from "@/components/library/format";

export const SEARCH_RESULT_LIMIT = 10;
export const MAX_SEARCH_QUESTION_LENGTH = 500;

export type SearchHit = Omit<SearchResult, "chunkId" | "documentId" | "sectionId"> & {
  chunkId: string;
  documentId: string;
  sectionId: string;
};

export type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "empty"; question: string }
  | { status: "error"; message: string }
  | { status: "results"; question: string; results: SearchHit[] };

export type SearchAction = (args: { question: string; limit: number }) => Promise<SearchHit[]>;

export async function runSearch(search: SearchAction, rawQuestion: string): Promise<SearchState> {
  const question = rawQuestion.trim().slice(0, MAX_SEARCH_QUESTION_LENGTH);
  if (!question) return { status: "idle" };
  try {
    const results = (await search({ question, limit: SEARCH_RESULT_LIMIT })).slice(0, SEARCH_RESULT_LIMIT);
    return results.length === 0 ? { status: "empty", question } : { status: "results", question, results };
  } catch (error) {
    return { status: "error", message: errorMessage(error) };
  }
}
