import { DefaultScheduler, Rating, State } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import { gradeSchedule, newSchedule, resetSchedule } from "./schedule";
import { Grade, ScheduleState } from "./validators";

describe("ScheduleState", () => {
  it("matches the State values of ts-fsrs", () => {
    expect(ScheduleState).toEqual({ ...State });
  });
});

describe("schedule", () => {
  it("matches DefaultScheduler FSRS-7 for each grade and a reset", async () => {
    const reference = await DefaultScheduler({ version: "FSRS-7" });
    const day = 24 * 60 * 60 * 1000;
    const start = Date.UTC(2026, 0, 1);
    const grades = [Grade.Good, Grade.Again, Grade.Hard, Grade.Easy, Grade.Good];
    const ratings = [Rating.Good, Rating.Again, Rating.Hard, Rating.Easy, Rating.Good];

    let schedule = await newSchedule(start);
    let card = reference.newCard({ now: new Date(start) });
    expect(schedule.dueAt).toBe(card.dueAt.getTime());

    for (const [index, grade] of grades.entries()) {
      const now = start + (index + 1) * 3 * day;
      schedule = await gradeSchedule(schedule, "card", grade, now);
      card = reference.review({ card, grade: ratings[index], now: new Date(now) }).card;
      expect(schedule.dueAt).toBe(card.dueAt.getTime());
      expect(schedule.stability).toBe(card.stability);
      expect(schedule.difficulty).toBe(card.difficulty);
      expect(schedule.state).toBe(card.state);
    }

    const resetAt = start + 30 * day;
    schedule = await resetSchedule(schedule, "card", resetAt);
    card = reference.forget({ card, now: new Date(resetAt) });
    expect(schedule.dueAt).toBe(card.dueAt.getTime());
    expect(schedule.state).toBe(card.state);
  });
});
