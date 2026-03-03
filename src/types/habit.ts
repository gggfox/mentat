import type { Id } from "../../convex/_generated/dataModel";

export type HabitType = "daily" | "progress";

export interface Habit {
  _id?: Id<"habits">;
  localId: string;
  name: string;
  color: string;
  type: HabitType;
  totalSteps?: number;
  targetDate?: string;
  archived: boolean;
  createdAt: number;
}

export interface HabitEntry {
  _id?: Id<"habitEntries">;
  localId: string;
  habitId: string;
  date: string;
  completed: boolean;
  value?: number;
}

export interface HabitStats {
  currentStreak: number;
  longestStreak: number;
  completionRate: number;
  totalCompleted: number;
  progressPercent?: number;
}
