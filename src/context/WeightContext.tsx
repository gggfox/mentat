import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { generateId } from "@/utils/generateId";
import { authClient } from "@/lib/auth-client";
import { mutationFailed, showError } from "@/lib/notice";
import { safeSetItem } from "@/lib/safeStorage";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface WeightEntry {
  _id?: Id<"weightEntries">;
  localId: string;
  weight: number;
  recordedAt: number;
}

// ---------------------------------------------------------------------------
// Storage key
// ---------------------------------------------------------------------------

const STORAGE_KEY = "weight-entries";

// ---------------------------------------------------------------------------
// Context value
// ---------------------------------------------------------------------------

interface WeightContextValue {
  entries: WeightEntry[];
  addEntry: (weight: number) => WeightEntry;
  updateEntry: (localId: string, weight: number) => void;
  removeEntry: (localId: string) => void;
  isLoaded: boolean;
}

const WeightContext = createContext<WeightContextValue | undefined>(undefined);

// ---------------------------------------------------------------------------
// Persist helpers
// ---------------------------------------------------------------------------

function loadFromStorage(): WeightEntry[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
}

function saveToStorage(data: WeightEntry[]) {
  if (!safeSetItem(STORAGE_KEY, JSON.stringify(data))) {
    showError("Could not save weight data on this device.");
  }
}

// ---------------------------------------------------------------------------
// Merge bailout helper
// ---------------------------------------------------------------------------

const WEIGHT_KEYS: (keyof WeightEntry)[] = ["_id", "localId", "weight", "recordedAt"];

function entriesMatch(prev: WeightEntry[], next: WeightEntry[]): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    for (const k of WEIGHT_KEYS) {
      if (prev[i][k] !== next[i][k]) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function WeightProvider({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const { data: session } = authClient.useSession();
  const convexEntries = useQuery(api.weightEntries.getAll, session ? undefined : "skip");
  const convexCreate = useMutation(api.weightEntries.create);
  const convexUpdate = useMutation(api.weightEntries.update);
  const convexRemove = useMutation(api.weightEntries.remove);

  useEffect(() => {
    setEntries(loadFromStorage());
    setIsLoaded(true);
  }, []);

  useEffect(() => {
    if (!isLoaded || !convexEntries) return;
    setEntries((prev) => {
      const convexIds = new Set(convexEntries.map((ce) => ce._id));
      const merged: WeightEntry[] = prev.filter(
        (e) => !e._id || convexIds.has(e._id)
      );
      for (const ce of convexEntries) {
        const idx = merged.findIndex(
          (e) => e.localId === ce.localId || e._id === ce._id
        );
        const mapped: WeightEntry = {
          _id: ce._id,
          localId: ce.localId ?? ce._id,
          weight: ce.weight,
          recordedAt: ce.recordedAt,
        };
        if (idx >= 0) {
          merged[idx] = mapped;
        } else {
          merged.push(mapped);
        }
      }
      if (entriesMatch(prev, merged)) return prev;
      saveToStorage(merged);
      return merged;
    });
  }, [convexEntries, isLoaded]);

  const addEntry = useCallback(
    (weight: number): WeightEntry => {
      const newEntry: WeightEntry = {
        localId: generateId(),
        weight,
        recordedAt: Date.now(),
      };
      const next = [...entriesRef.current, newEntry];
      setEntries(next);
      saveToStorage(next);
      convexCreate({
        weight: newEntry.weight,
        recordedAt: newEntry.recordedAt,
        localId: newEntry.localId,
      }).catch(mutationFailed("save the weight entry"));
      return newEntry;
    },
    [convexCreate]
  );

  const updateEntry = useCallback(
    (localId: string, weight: number) => {
      const next = entriesRef.current.map((e) =>
        e.localId === localId ? { ...e, weight } : e
      );
      setEntries(next);
      saveToStorage(next);
      const entry = entriesRef.current.find((e) => e.localId === localId);
      if (entry?._id) {
        convexUpdate({ id: entry._id, weight }).catch(
          mutationFailed("update the weight entry")
        );
      }
    },
    [convexUpdate]
  );

  const removeEntry = useCallback(
    (localId: string) => {
      const entry = entriesRef.current.find((e) => e.localId === localId);
      const next = entriesRef.current.filter((e) => e.localId !== localId);
      setEntries(next);
      saveToStorage(next);
      if (entry?._id) {
        convexRemove({ id: entry._id }).catch(
          mutationFailed("remove the weight entry")
        );
      }
    },
    [convexRemove]
  );

  const value = useMemo(
    () => ({ entries, addEntry, updateEntry, removeEntry, isLoaded }),
    [entries, addEntry, updateEntry, removeEntry, isLoaded]
  );

  if (!isLoaded) return null;

  return (
    <WeightContext.Provider value={value}>
      {children}
    </WeightContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useWeight(): WeightContextValue {
  const ctx = useContext(WeightContext);
  if (!ctx) {
    throw new Error("useWeight must be used within a WeightProvider");
  }
  return ctx;
}
