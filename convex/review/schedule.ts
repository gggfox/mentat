import { DefaultScheduler, Rating } from "ts-fsrs";
import { Grade, type Schedule } from "./validators";

const RATING_BY_GRADE = {
  [Grade.Again]: Rating.Again,
  [Grade.Hard]: Rating.Hard,
  [Grade.Good]: Rating.Good,
  [Grade.Easy]: Rating.Easy,
} as const;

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
