import { v, type Infer } from "convex/values";

/** The four grades of a Review. See GLOSSARY.md. */
export const Grade = {
  Again: "again",
  Hard: "hard",
  Good: "good",
  Easy: "easy",
} as const;

export type Grade = (typeof Grade)[keyof typeof Grade];

export const gradeValidator = v.union(
  v.literal(Grade.Again),
  v.literal(Grade.Hard),
  v.literal(Grade.Good),
  v.literal(Grade.Easy)
);

/** The FSRS states of a Card. The values match `State` in ts-fsrs. */
export const ScheduleState = {
  New: 0,
  Learning: 1,
  Review: 2,
  Relearning: 3,
} as const;

export const scheduleStateValidator = v.union(
  v.literal(ScheduleState.New),
  v.literal(ScheduleState.Learning),
  v.literal(ScheduleState.Review),
  v.literal(ScheduleState.Relearning)
);

/** The FSRS schedule of one Card, as ts-fsrs makes it, with times in milliseconds. */
export const scheduleValidator = v.object({
  state: scheduleStateValidator,
  scheduleStatus: v.union(
    v.literal("new"),
    v.literal("learning"),
    v.literal("review")
  ),
  dueAt: v.number(),
  lastReviewAt: v.union(v.number(), v.null()),
  stability: v.number(),
  stabilityFast: v.number(),
  difficulty: v.number(),
  reps: v.number(),
  lapses: v.number(),
  scheduledDays: v.number(),
  learningStep: v.number(),
});

export type Schedule = Infer<typeof scheduleValidator>;
