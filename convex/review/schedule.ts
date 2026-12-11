import {
  DEFAULT_MAXIMUM_INTERVAL,
  Rating,
  dateChrono,
  defaultLearningSteps,
  defaultRelearningSteps,
  defineScheduler,
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware,
} from "ts-fsrs";
import { FSRS7Model, migrateFSRS7Parameters } from "ts-fsrs/models/fsrs-7";
import { Grade, type Schedule } from "./validators";
import { toDate } from "../lib/time";

const RATING_BY_GRADE = {
  [Grade.Again]: Rating.Again,
  [Grade.Hard]: Rating.Hard,
  [Grade.Good]: Rating.Good,
  [Grade.Easy]: Rating.Easy,
} as const;

// Same as `DefaultScheduler({ version: "FSRS-7" })`, which loads the model
// with a dynamic import that the Convex runtime rejects (#92).
const fsrs = defineScheduler({ model: FSRS7Model, chrono: dateChrono })
  .use(
    schedulerDesiredRetentionMiddleware,
    schedulerFuzzingMiddleware,
    schedulerStatsMiddleware,
    schedulerScheduledDaysMiddleware,
    schedulerLearningStepsMiddleware,
    schedulerMaximumIntervalMiddleware,
    schedulerMonotonicIntervalMiddleware,
  )
  .create({
    config: {
      fractionalDays: true,
      weights: migrateFSRS7Parameters(),
      enableShortTerm: true,
      desiredRetention: 0.9,
      learningSteps: Array.from(defaultLearningSteps),
      relearningSteps: Array.from(defaultRelearningSteps),
      allowModelOverride: true,
      enableFuzz: false,
      maximumInterval: DEFAULT_MAXIMUM_INTERVAL,
    },
  });

type SchedulerCard = ReturnType<typeof fsrs.newCard>;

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
    dueAt: toDate(schedule.dueAt),
    lastReviewAt: schedule.lastReviewAt === null ? null : toDate(schedule.lastReviewAt),
  };
}

/** The schedule of a new Card. A new Card is Due at once. */
export async function newSchedule(now: number): Promise<Schedule> {
  return toStored(fsrs.newCard({ now: toDate(now) }));
}

/** The schedule after a Review with this grade. */
export async function gradeSchedule(schedule: Schedule, cardId: string, grade: Grade, now: number): Promise<Schedule> {
  const result = fsrs.review({
    card: fromStored(schedule, cardId),
    grade: RATING_BY_GRADE[grade],
    now: toDate(now),
  });
  return toStored(result.card);
}

/** The schedule of a Card that starts again as new. */
export async function resetSchedule(schedule: Schedule, cardId: string, now: number): Promise<Schedule> {
  return toStored(fsrs.forget({ card: fromStored(schedule, cardId), now: toDate(now) }));
}
