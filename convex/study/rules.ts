import { ConvexError, v, type Infer } from "convex/values";
import { DocumentKind } from "../library/document";

export const STUDY_LIMITS = {
  sectionsPerSession: 3,
  textLength: 1000,
  attemptTextLength: 4000,
  attemptsPerSession: 200,
  gaps: 10,
  gapLength: 300,
  maxScore: 4,
  weakScore: 2,
  recordsPerFinish: 10,
  sessionsPerDocument: 500,
  recordsPerDocument: 500,
  scannedSessions: 500,
  historySessions: 20,
  defaultHistorySessions: 5,
  historySections: 100,
  historyRecords: 50,
  historyAttempts: 30,
  books: 100,
} as const;

export const AttemptKind = {
  Pretest: "pretest",
  ExplainBack: "explainBack",
  Why: "why",
  Quiz: "quiz",
  Posttest: "posttest",
} as const;

export const attemptKindValidator = v.union(
  v.literal(AttemptKind.Pretest),
  v.literal(AttemptKind.ExplainBack),
  v.literal(AttemptKind.Why),
  v.literal(AttemptKind.Quiz),
  v.literal(AttemptKind.Posttest),
);

export type AttemptKind = Infer<typeof attemptKindValidator>;

export const RecordKind = {
  Understood: "understood",
  PriorKnowledge: "priorKnowledge",
  Misconception: "misconception",
  GoalChange: "goalChange",
} as const;

export const recordKindValidator = v.union(
  v.literal(RecordKind.Understood),
  v.literal(RecordKind.PriorKnowledge),
  v.literal(RecordKind.Misconception),
  v.literal(RecordKind.GoalChange),
);

export type RecordKind = Infer<typeof recordKindValidator>;

export const scoreSumValidator = v.object({ total: v.number(), count: v.number() });

export const studySectionValidator = v.object({
  sectionId: v.id("sections"),
  location: v.string(),
  pretest: v.optional(scoreSumValidator),
  explainBack: v.optional(v.number()),
  posttest: v.optional(scoreSumValidator),
});

export const newRecordValidator = v.object({
  kind: recordKindValidator,
  text: v.string(),
  evidence: v.optional(v.string()),
  sectionId: v.optional(v.string()),
  supersedes: v.optional(v.string()),
});

export const StudyError = {
  SessionNotFound: "Study session not found",
  SessionClosed: "This Study session is closed. Start a new one",
  RecordNotFound: "Learning record not found",
  RecordSuperseded: "A newer learning record replaced this one",
  NotABook: "A Study session needs a book: an EPUB or a PDF",
  BookNotReady: "This book is not ready. Wait until the Library shows it as ready",
  SectionCount: `A Study session has 1 to ${STUDY_LIMITS.sectionsPerSession} different Sections`,
  SectionNotInSession: "This Section is not in the Study session",
  FigureNotInSession: "This Figure is not in a Section of the Study session",
  InvalidScore: `A score is a whole number from 0 to ${STUDY_LIMITS.maxScore}`,
  TooManyAttempts: `A Study session has at most ${STUDY_LIMITS.attemptsPerSession} Attempts`,
  TooManyGaps: `An Attempt has at most ${STUDY_LIMITS.gaps} gaps`,
  TooManyRecords: `Save at most ${STUDY_LIMITS.recordsPerFinish} learning records for each Study session`,
  TooManyBookSessions: `A book has at most ${STUDY_LIMITS.sessionsPerDocument} Study sessions`,
  TooManyBookRecords: `A book has at most ${STUDY_LIMITS.recordsPerDocument} learning records. Delete one first`,
  NothingToChange: "Give a text, an evidence or a kind to change",
} as const;

export function requiredText(name: string, input: string, maxLength: number = STUDY_LIMITS.textLength): string {
  const text = input.trim();
  if (!text) throw new ConvexError(`The ${name} is empty`);
  if (text.length > maxLength) throw new ConvexError(`The ${name} has at most ${maxLength} characters`);
  return text;
}

export function optionalText(name: string, input: string | undefined): string | undefined {
  return input?.trim() ? requiredText(name, input) : undefined;
}

export function parseScore(score: number): number {
  if (!Number.isInteger(score) || score < 0 || score > STUDY_LIMITS.maxScore) {
    throw new ConvexError(StudyError.InvalidScore);
  }
  return score;
}

export function parseGaps(gaps: readonly string[]): string[] {
  if (gaps.length > STUDY_LIMITS.gaps) throw new ConvexError(StudyError.TooManyGaps);
  return gaps.map((gap) => requiredText("gap", gap, STUDY_LIMITS.gapLength));
}

export function isBook(kind: string): boolean {
  return kind === DocumentKind.Epub || kind === DocumentKind.Pdf;
}
