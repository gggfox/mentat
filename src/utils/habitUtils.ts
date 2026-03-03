import type { Habit, HabitEntry, HabitStats } from "@/types/habit";

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function todayStr(): string {
  return toDateStr(new Date());
}

export function calculateCurrentStreak(entries: HabitEntry[]): number {
  const completed = new Set(
    entries.filter((e) => e.completed).map((e) => e.date)
  );
  if (completed.size === 0) return 0;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let streak = 0;
  let cursor = new Date(today);

  const todayKey = toDateStr(cursor);
  if (!completed.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  while (completed.has(toDateStr(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

export function calculateLongestStreak(entries: HabitEntry[]): number {
  const dates = entries
    .filter((e) => e.completed)
    .map((e) => e.date)
    .sort();
  if (dates.length === 0) return 0;

  let longest = 1;
  let current = 1;

  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1]);
    const curr = new Date(dates[i]);
    const diffMs = curr.getTime() - prev.getTime();
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      current++;
      longest = Math.max(longest, current);
    } else if (diffDays > 1) {
      current = 1;
    }
  }

  return longest;
}

export function getCompletionRate(
  entries: HabitEntry[],
  startDate: string,
  endDate: string
): number {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const totalDays =
    Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
  if (totalDays <= 0) return 0;

  const completedInRange = entries.filter(
    (e) => e.completed && e.date >= startDate && e.date <= endDate
  ).length;

  return completedInRange / totalDays;
}

export function getProgressPercent(
  entries: HabitEntry[],
  totalSteps: number
): number {
  if (totalSteps <= 0) return 0;
  const completedSteps = entries.filter((e) => e.completed).length;
  return Math.min(1, completedSteps / totalSteps);
}

export function getEntriesByMonth(
  entries: HabitEntry[],
  year: number,
  month: number
): HabitEntry[] {
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  return entries.filter((e) => e.date.startsWith(prefix));
}

export function getEntriesByYear(
  entries: HabitEntry[],
  year: number
): HabitEntry[] {
  const prefix = `${year}-`;
  return entries.filter((e) => e.date.startsWith(prefix));
}

export function getIntensityLevel(
  entry: HabitEntry | undefined,
  habit: Habit
): 0 | 1 | 2 | 3 | 4 {
  if (!entry || !entry.completed) return 0;

  if (habit.type === "daily") {
    return 4;
  }

  if (habit.type === "progress" && habit.totalSteps && entry.value) {
    const ratio = entry.value / habit.totalSteps;
    if (ratio >= 0.75) return 4;
    if (ratio >= 0.5) return 3;
    if (ratio >= 0.25) return 2;
    return 1;
  }

  return entry.completed ? 4 : 0;
}

export function getHabitStats(entries: HabitEntry[], habit: Habit): HabitStats {
  const totalCompleted = entries.filter((e) => e.completed).length;
  const today = todayStr();
  const startOfYear = `${new Date().getFullYear()}-01-01`;

  return {
    currentStreak: calculateCurrentStreak(entries),
    longestStreak: calculateLongestStreak(entries),
    completionRate: getCompletionRate(entries, startOfYear, today),
    totalCompleted,
    progressPercent:
      habit.type === "progress" && habit.totalSteps
        ? getProgressPercent(entries, habit.totalSteps)
        : undefined,
  };
}

export interface GridCell {
  date: string;
  dayOfWeek: number;
  week: number;
}

export function generateYearGrid(year: number): GridCell[] {
  const cells: GridCell[] = [];
  const start = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);

  const startDay = start.getDay();
  const mondayOffset = startDay === 0 ? 6 : startDay - 1;

  const cursor = new Date(start);
  while (cursor <= end) {
    const dayOfYear = Math.floor(
      (cursor.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)
    );
    const adjustedDay = dayOfYear + mondayOffset;
    const week = Math.floor(adjustedDay / 7);
    const dayOfWeek = (cursor.getDay() + 6) % 7; // Mon=0 ... Sun=6

    cells.push({
      date: toDateStr(cursor),
      dayOfWeek,
      week,
    });
    cursor.setDate(cursor.getDate() + 1);
  }

  return cells;
}

export interface MonthCell {
  date: string;
  dayOfWeek: number;
  isCurrentMonth: boolean;
}

export function generateMonthGrid(year: number, month: number): MonthCell[] {
  const cells: MonthCell[] = [];
  const first = new Date(year, month - 1, 1);
  const firstDow = (first.getDay() + 6) % 7; // Mon=0

  const gridStart = new Date(first);
  gridStart.setDate(gridStart.getDate() - firstDow);

  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + i);
    const isCurrentMonth =
      d.getMonth() === month - 1 && d.getFullYear() === year;

    cells.push({
      date: toDateStr(d),
      dayOfWeek: (d.getDay() + 6) % 7,
      isCurrentMonth,
    });

    if (i >= 35 && !isCurrentMonth) break;
  }

  return cells;
}

export function getWeekDates(referenceDate: Date): string[] {
  const d = new Date(referenceDate);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);

  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(toDateStr(d));
    d.setDate(d.getDate() + 1);
  }
  return dates;
}

export function formatDate(dateStr: string): string {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatMonthYear(year: number, month: number): string {
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export { todayStr, toDateStr };
