import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Id } from "../../convex/_generated/dataModel";
import { mutationFailed } from "@/lib/notice";
import { generateId } from "@/utils/generateId";
import type { Habit, HabitEntry, HabitType } from "@/types/habit";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MutationFn = (args: any) => Promise<any>;

export interface HabitConvexMutations {
  createHabit: MutationFn | null;
  updateHabit: MutationFn | null;
  removeHabit: MutationFn | null;
  upsertEntry: MutationFn | null;
  removeEntry: MutationFn | null;
}

const NULL_CONVEX: HabitConvexMutations = {
  createHabit: null,
  updateHabit: null,
  removeHabit: null,
  upsertEntry: null,
  removeEntry: null,
};

interface HabitState {
  habits: Habit[];
  entries: HabitEntry[];
  isHydrated: boolean;

  _convex: HabitConvexMutations;
  _setConvexMutations: (mutations: HabitConvexMutations) => void;

  _syncingIds: Set<string>;
  _markSyncing: (localId: string) => void;
  _unmarkSyncing: (localId: string) => void;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _mergeHabits: (convexHabits: any[]) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  _mergeEntries: (convexEntries: any[]) => void;

  addHabit: (input: {
    name: string;
    color: string;
    type: HabitType;
    totalSteps?: number;
    targetDate?: string;
  }) => Habit;
  updateHabit: (
    localId: string,
    fields: {
      name?: string;
      color?: string;
      type?: HabitType;
      totalSteps?: number;
      targetDate?: string;
      archived?: boolean;
    }
  ) => void;
  archiveHabit: (localId: string) => void;
  removeHabit: (localId: string) => void;

  toggleEntry: (habitLocalId: string, date: string) => void;
  setEntryValue: (habitLocalId: string, date: string, value: number) => void;

  getHabit: (localId: string) => Habit | undefined;
  getEntriesForHabit: (habitId: string) => HabitEntry[];
  getEntriesForDate: (date: string) => HabitEntry[];
  getEntry: (habitId: string, date: string) => HabitEntry | undefined;
}

// ---------------------------------------------------------------------------
// Merge bailout helper – avoids unnecessary set() when data is unchanged
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function arraysMatch<T extends Record<string, any>>(
  prev: T[],
  next: T[],
  keys: (keyof T)[]
): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    for (const k of keys) {
      if (prev[i][k] !== next[i][k]) return false;
    }
  }
  return true;
}

const HABIT_KEYS: (keyof Habit)[] = [
  "_id",
  "localId",
  "name",
  "color",
  "type",
  "totalSteps",
  "targetDate",
  "archived",
  "createdAt",
];
const ENTRY_KEYS: (keyof HabitEntry)[] = [
  "_id",
  "localId",
  "habitId",
  "date",
  "completed",
  "value",
];

// ---------------------------------------------------------------------------

export const useHabitStore = create<HabitState>()(
  persist(
    (set, get) => ({
      habits: [],
      entries: [],
      isHydrated: false,

      _convex: NULL_CONVEX,
      _setConvexMutations: (mutations) => set({ _convex: mutations }),

      _syncingIds: new Set<string>(),
      _markSyncing: (localId) => {
        const next = new Set(get()._syncingIds);
        next.add(localId);
        set({ _syncingIds: next });
      },
      _unmarkSyncing: (localId) => {
        const next = new Set(get()._syncingIds);
        next.delete(localId);
        set({ _syncingIds: next });
      },

      _mergeHabits: (convexHabits) => {
        set((s) => {
          const convexIds = new Set(
            convexHabits.map((ch: { _id: string }) => ch._id)
          );
          const merged: Habit[] = s.habits.filter(
            (h) => !h._id || convexIds.has(h._id)
          );
          for (const ch of convexHabits) {
            const idx = merged.findIndex(
              (h) => h.localId === ch.localId || h._id === ch._id
            );
            const mapped: Habit = {
              _id: ch._id,
              localId: ch.localId ?? ch._id,
              name: ch.name,
              color: ch.color,
              type: ch.type,
              totalSteps: ch.totalSteps ?? undefined,
              targetDate: ch.targetDate ?? undefined,
              archived: ch.archived,
              createdAt: ch.createdAt,
            };
            if (idx >= 0) {
              merged[idx] = mapped;
            } else {
              merged.push(mapped);
            }
          }
          if (arraysMatch(s.habits, merged, HABIT_KEYS)) return s;
          return { habits: merged };
        });
      },

      _mergeEntries: (convexEntries) => {
        set((s) => {
          const convexIds = new Set(
            convexEntries.map((ce: { _id: string }) => ce._id)
          );
          const merged: HabitEntry[] = s.entries.filter(
            (e) => !e._id || convexIds.has(e._id)
          );
          for (const ce of convexEntries) {
            const idx = merged.findIndex(
              (e) => e.localId === ce.localId || e._id === ce._id
            );
            const mapped: HabitEntry = {
              _id: ce._id,
              localId: ce.localId ?? ce._id,
              habitId: ce.habitId,
              date: ce.date,
              completed: ce.completed,
              value: ce.value ?? undefined,
            };
            if (idx >= 0) {
              merged[idx] = mapped;
            } else {
              merged.push(mapped);
            }
          }
          if (arraysMatch(s.entries, merged, ENTRY_KEYS)) return s;
          return { entries: merged };
        });
      },

      addHabit: (input) => {
        const newHabit: Habit = {
          ...input,
          localId: generateId(),
          archived: false,
          createdAt: Date.now(),
        };
        set((s) => ({ habits: [...s.habits, newHabit] }));
        get()
          ._convex.createHabit?.({
            name: newHabit.name,
            color: newHabit.color,
            type: newHabit.type,
            totalSteps: newHabit.totalSteps,
            targetDate: newHabit.targetDate,
            archived: false,
            createdAt: newHabit.createdAt,
            localId: newHabit.localId,
          })
          ?.catch(mutationFailed("save the habit"));
        return newHabit;
      },

      updateHabit: (localId, fields) => {
        set((s) => ({
          habits: s.habits.map((h) =>
            h.localId === localId ? { ...h, ...fields } : h
          ),
        }));
        const habit = get().habits.find((h) => h.localId === localId);
        if (habit?._id) {
          get()
            ._convex.updateHabit?.({ id: habit._id, ...fields })
            ?.catch(mutationFailed("update the habit"));
        }
      },

      archiveHabit: (localId) => {
        get().updateHabit(localId, { archived: true });
      },

      removeHabit: (localId) => {
        const habit = get().habits.find((h) => h.localId === localId);
        set((s) => ({
          habits: s.habits.filter((h) => h.localId !== localId),
          entries: s.entries.filter((e) => e.habitId !== localId),
        }));
        if (habit?._id) {
          get()._convex.removeHabit?.({ id: habit._id })?.catch(mutationFailed("remove the habit"));
        }
      },

      toggleEntry: (habitLocalId, date) => {
        const existing = get().entries.find(
          (e) => e.habitId === habitLocalId && e.date === date
        );

        if (existing) {
          const newCompleted = !existing.completed;
          set((s) => ({
            entries: s.entries.map((e) =>
              e.localId === existing.localId
                ? { ...e, completed: newCompleted }
                : e
            ),
          }));
          get()
            ._convex.upsertEntry?.({
              habitId: habitLocalId,
              date,
              completed: newCompleted,
              value: existing.value,
              localId: existing.localId,
            })
            ?.catch(mutationFailed("save the habit entry"));
        } else {
          const newEntry: HabitEntry = {
            localId: generateId(),
            habitId: habitLocalId,
            date,
            completed: true,
          };
          set((s) => ({ entries: [...s.entries, newEntry] }));
          get()
            ._convex.upsertEntry?.({
              habitId: newEntry.habitId,
              date: newEntry.date,
              completed: newEntry.completed,
              localId: newEntry.localId,
            })
            ?.catch(mutationFailed("save the habit entry"));
        }
      },

      setEntryValue: (habitLocalId, date, value) => {
        const existing = get().entries.find(
          (e) => e.habitId === habitLocalId && e.date === date
        );

        if (existing) {
          set((s) => ({
            entries: s.entries.map((e) =>
              e.localId === existing.localId
                ? { ...e, value, completed: true }
                : e
            ),
          }));
          get()
            ._convex.upsertEntry?.({
              habitId: habitLocalId,
              date,
              completed: true,
              value,
              localId: existing.localId,
            })
            ?.catch(mutationFailed("save the habit entry"));
        } else {
          const newEntry: HabitEntry = {
            localId: generateId(),
            habitId: habitLocalId,
            date,
            completed: true,
            value,
          };
          set((s) => ({ entries: [...s.entries, newEntry] }));
          get()
            ._convex.upsertEntry?.({
              habitId: newEntry.habitId,
              date: newEntry.date,
              completed: true,
              value,
              localId: newEntry.localId,
            })
            ?.catch(mutationFailed("save the habit entry"));
        }
      },

      getHabit: (localId) => get().habits.find((h) => h.localId === localId),

      getEntriesForHabit: (habitId) =>
        get().entries.filter((e) => e.habitId === habitId),

      getEntriesForDate: (date) => get().entries.filter((e) => e.date === date),

      getEntry: (habitId, date) =>
        get().entries.find((e) => e.habitId === habitId && e.date === date),
    }),
    {
      name: "habit-store",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        habits: state.habits,
        entries: state.entries,
      }),
      onRehydrateStorage: () => () => {
        useHabitStore.setState({ isHydrated: true });
      },
      skipHydration: true,
    }
  )
);
