import { v, type Infer } from "convex/values";
import { factTypeValidator } from "./fact";
import { sameSource, sourceValidator } from "./source";
import { scheduleValidator, type Schedule } from "./validators";

export const MAX_FILE_FACTS = 500;
export const IMPORT_BATCH_SIZE = 100;
export const MAX_ID_LENGTH = 100;
export const FACT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export const fileScheduleValidator = v.object({
  frontToBack: v.optional(scheduleValidator),
  backToFront: v.optional(scheduleValidator),
});

export const fileFactValidator = v.object({
  id: v.string(),
  type: factTypeValidator,
  tags: v.array(v.string()),
  front: v.string(),
  back: v.optional(v.string()),
  choices: v.optional(v.array(v.string())),
  answerIndex: v.optional(v.number()),
  explanation: v.optional(v.string()),
  source: v.optional(sourceValidator),
  schedule: v.optional(fileScheduleValidator),
});

export type FileFact = Infer<typeof fileFactValidator>;
export type FileSchedule = Infer<typeof fileScheduleValidator>;

export const ImportStatus = {
  New: "new",
  Changed: "changed",
  Unchanged: "unchanged",
} as const;

export type ImportStatus = (typeof ImportStatus)[keyof typeof ImportStatus];

function sameList(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

const SCHEDULE_KEYS = [
  "state",
  "scheduleStatus",
  "dueAt",
  "lastReviewAt",
  "stability",
  "stabilityFast",
  "difficulty",
  "reps",
  "lapses",
  "scheduledDays",
  "learningStep",
] as const;

function sameOneSchedule(a: Schedule | undefined, b: Schedule | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return SCHEDULE_KEYS.every((key) => a[key] === b[key]);
}

function sameSchedule(a: FileSchedule | undefined, b: FileSchedule | undefined): boolean {
  if (b === undefined) return true;
  return sameOneSchedule(a?.frontToBack, b.frontToBack) && sameOneSchedule(a?.backToFront, b.backToFront);
}

export function sameFileFact(existing: FileFact, incoming: FileFact): boolean {
  return (
    existing.type === incoming.type &&
    existing.front === incoming.front &&
    existing.back === incoming.back &&
    existing.answerIndex === incoming.answerIndex &&
    existing.explanation === incoming.explanation &&
    sameList(existing.choices, incoming.choices) &&
    sameList(existing.tags, incoming.tags) &&
    (incoming.source === undefined || sameSource(existing.source, incoming.source)) &&
    sameSchedule(existing.schedule, incoming.schedule)
  );
}
