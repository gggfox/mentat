import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../../convex/_generated/api";
import type { RecordKind } from "../../../convex/study/rules";
import { errorMessage } from "@/components/library/format";

export type StudyBook = FunctionReturnType<typeof api.study.history.books>[number];
export type CurrentStudySession = NonNullable<FunctionReturnType<typeof api.study.history.current>>;
export type StudyRecord = FunctionReturnType<typeof api.study.history.book>["records"][number];

export const RECORD_LABEL: Record<RecordKind, string> = {
  understood: "Understood",
  priorKnowledge: "Known before",
  misconception: "Wrong idea",
  goalChange: "New goal",
};

export const SESSION_LABEL: Record<StudyBook["lastSession"]["state"], string> = {
  open: "Open",
  finished: "Finished",
  stopped: "Stopped early",
};

export function formatScore(score: number | null): string {
  return score === null ? "–" : String(score);
}

export function bookTitle(title: string): string {
  return title || "Book without a title";
}

export function studyError(error: unknown): string {
  return error instanceof ConvexError && typeof error.data === "string" ? error.data : errorMessage(error);
}
