import { useEffect, useCallback } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useHabitStore } from "@/stores/habitStore";
import type { Habit, HabitEntry } from "@/types/habit";
import { authClient } from "@/lib/auth-client";

export function useHabitSync() {
  const isHydrated = useHabitStore((s) => s.isHydrated);
  const { data: session } = authClient.useSession();

  const convexHabits = useQuery(api.habits.getAll, session ? undefined : "skip");
  const convexEntries = useQuery(api.habitEntries.getAll, session ? undefined : "skip");

  const createHabit = useMutation(api.habits.create);
  const updateHabit = useMutation(api.habits.update);
  const removeHabit = useMutation(api.habits.remove);
  const upsertEntry = useMutation(api.habitEntries.upsert);
  const removeEntry = useMutation(api.habitEntries.remove);

  useEffect(() => {
    useHabitStore.getState()._setConvexMutations({
      createHabit,
      updateHabit,
      removeHabit,
      upsertEntry,
      removeEntry,
    });
  }, [createHabit, updateHabit, removeHabit, upsertEntry, removeEntry]);

  useEffect(() => {
    if (!isHydrated || !convexHabits) return;
    useHabitStore.getState()._mergeHabits(convexHabits);
  }, [convexHabits, isHydrated]);

  useEffect(() => {
    if (!isHydrated || !convexEntries) return;
    useHabitStore.getState()._mergeEntries(convexEntries);
  }, [convexEntries, isHydrated]);

  const pushUnsynced = useCallback(() => {
    const state = useHabitStore.getState();
    const { _convex, _syncingIds, _markSyncing, _unmarkSyncing } = state;

    const unsyncedHabits = state.habits.filter((h: Habit) => !h._id && !_syncingIds.has(h.localId));
    for (const habit of unsyncedHabits) {
      _markSyncing(habit.localId);
      _convex
        .createHabit?.({
          name: habit.name,
          color: habit.color,
          type: habit.type,
          totalSteps: habit.totalSteps,
          targetDate: habit.targetDate,
          archived: habit.archived,
          createdAt: habit.createdAt,
          localId: habit.localId,
        })
        ?.catch((err: unknown) => {
          console.error("Failed to push habit", habit.localId, err);
          _unmarkSyncing(habit.localId);
        });
    }

    const unsyncedEntries = state.entries.filter((e: HabitEntry) => !e._id && !_syncingIds.has(e.localId));
    for (const entry of unsyncedEntries) {
      _markSyncing(entry.localId);
      _convex
        .upsertEntry?.({
          habitId: entry.habitId,
          date: entry.date,
          completed: entry.completed,
          value: entry.value,
          localId: entry.localId,
        })
        ?.catch((err: unknown) => {
          console.error("Failed to push habit entry", entry.localId, err);
          _unmarkSyncing(entry.localId);
        });
    }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a change in the Convex data must push the unsynced rows again.
  useEffect(() => {
    if (!isHydrated || !session) return;
    pushUnsynced();
  }, [convexHabits, convexEntries, isHydrated, session, pushUnsynced]);
}
