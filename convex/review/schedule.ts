import { v, type Infer } from "convex/values";
import { DefaultScheduler, Rating, State } from "ts-fsrs";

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

const RATING_BY_GRADE = {
  [Grade.Again]: Rating.Again,
  [Grade.Hard]: Rating.Hard,
  [Grade.Good]: Rating.Good,
  [Grade.Easy]: Rating.Easy,
} as const;

export { State as ScheduleState };

export const scheduleStateValidator = v.union(
  v.literal(State.New),
  v.literal(State.Learning),
  v.literal(State.Review),
  v.literal(State.Relearning)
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

function createScheduler() {
  return DefaultScheduler({ version: "FSRS-7" });
}

type Scheduler = Awaited<ReturnType<typeof createScheduler>>;
type SchedulerCard = ReturnType<Scheduler["newCard"]>;

let scheduler: Promise<Scheduler> | undefined;

function getScheduler() {
  scheduler ??= createScheduler();
  return scheduler;
}

function toStored(card: SchedulerCard): Schedule {
  return {
    state: card.state,
    scheduleStatus: card.scheduleStatus,
    dueAt: card.dueAt.getTime(),
    lastReviewAt: card.lastReviewAt?.getTime() ?? null,
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningStep,
  };
}

function fromStored(schedule: Schedule, cardId: string): SchedulerCard {
  return {
    ...schedule,
    cardId,
    dueAt: new Date(schedule.dueAt),
    lastReviewAt:
      schedule.lastReviewAt === null ? null : new Date(schedule.lastReviewAt),
  };
}

/** The schedule of a new Card. A new Card is Due at once. */
export async function newSchedule(now: number): Promise<Schedule> {
  const fsrs = await getScheduler();
  return toStored(fsrs.newCard({ now: new Date(now) }));
}

/** The schedule after a Review with this grade. */
export async function gradeSchedule(
  schedule: Schedule,
  cardId: string,
  grade: Grade,
  now: number
): Promise<Schedule> {
  const fsrs = await getScheduler();
  const result = fsrs.review({
    card: fromStored(schedule, cardId),
    grade: RATING_BY_GRADE[grade],
    now: new Date(now),
  });
  return toStored(result.card);
}

/** The schedule of a Card that starts again as new. */
export async function resetSchedule(
  schedule: Schedule,
  cardId: string,
  now: number
): Promise<Schedule> {
  const fsrs = await getScheduler();
  return toStored(fsrs.forget({ card: fromStored(schedule, cardId), now: new Date(now) }));
}
