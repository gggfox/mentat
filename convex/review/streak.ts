export const MAX_STREAK_DAYS = 3650;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * The day number of a time, in the time zone of the user.
 * `tzOffsetMinutes` is the value of `Date.getTimezoneOffset()`.
 */
export function dayIndex(time: number, tzOffsetMinutes: number): number {
  return Math.floor((time - tzOffsetMinutes * MINUTE_MS) / DAY_MS);
}

/** The first millisecond of a day, in the time zone of the user. */
export function dayStartOf(day: number, tzOffsetMinutes: number): number {
  return day * DAY_MS + tzOffsetMinutes * MINUTE_MS;
}

/**
 * The days in a row with at least one Review, from the latest Review.
 * The streak lives on if the latest Review is from today or from yesterday.
 * `reviewTimes` must go from the latest time to the earliest time.
 */
export function streakLength(
  reviewTimes: Iterable<number>,
  now: number,
  tzOffsetMinutes: number
): number {
  const today = dayIndex(now, tzOffsetMinutes);
  let streak = 0;
  let expected = today;
  for (const time of reviewTimes) {
    const day = dayIndex(time, tzOffsetMinutes);
    if (day === expected) {
      streak++;
      expected = day - 1;
    } else if (streak === 0 && day === today - 1) {
      streak = 1;
      expected = day - 1;
    } else if (day < expected) {
      break;
    }
  }
  return streak;
}
