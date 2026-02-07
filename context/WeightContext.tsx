import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { generateId } from "@/utils/generateId";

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
  removeEntry: (localId: string) => void;
  isLoaded: boolean;
}

const WeightContext = createContext<WeightContextValue | undefined>(undefined);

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

  // -----------------------------------------------------------------------
  // Convex queries (will be undefined when offline)
  // -----------------------------------------------------------------------
  const convexEntries = useQuery(api.weightEntries.getAll);

  // Convex mutations
  const convexCreate = useMutation(api.weightEntries.create);
  const convexRemove = useMutation(api.weightEntries.remove);

  // -----------------------------------------------------------------------
  // Persist helper
  // -----------------------------------------------------------------------
  const persist = useCallback((data: WeightEntry[]) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(
      console.error
    );
  }, []);

  // -----------------------------------------------------------------------
  // Load from AsyncStorage on mount
  // -----------------------------------------------------------------------
  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved) setEntries(JSON.parse(saved));
      } catch (e) {
        console.error("Failed to load weight data from storage", e);
      } finally {
        setIsLoaded(true);
      }
    })();
  }, []);

  // -----------------------------------------------------------------------
  // Sync FROM Convex when data arrives (merge by localId)
  // -----------------------------------------------------------------------
  useEffect(() => {
    if (!isLoaded || !convexEntries) return;
    setEntries((prev) => {
      const merged = [...prev];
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
      persist(merged);
      return merged;
    });
  }, [convexEntries, isLoaded, persist]);

  // -----------------------------------------------------------------------
  // Operations
  // -----------------------------------------------------------------------
  const addEntry = useCallback(
    (weight: number): WeightEntry => {
      const newEntry: WeightEntry = {
        localId: generateId(),
        weight,
        recordedAt: Date.now(),
      };
      const next = [...entriesRef.current, newEntry];
      setEntries(next);
      persist(next);
      // Fire-and-forget Convex sync
      convexCreate({
        weight: newEntry.weight,
        recordedAt: newEntry.recordedAt,
        localId: newEntry.localId,
      }).catch(console.error);
      return newEntry;
    },
    [convexCreate, persist]
  );

  const removeEntry = useCallback(
    (localId: string) => {
      const entry = entriesRef.current.find((e) => e.localId === localId);
      const next = entriesRef.current.filter((e) => e.localId !== localId);
      setEntries(next);
      persist(next);
      if (entry?._id) {
        convexRemove({ id: entry._id }).catch(console.error);
      }
    },
    [convexRemove, persist]
  );

  // -----------------------------------------------------------------------
  // Render
  // -----------------------------------------------------------------------
  if (!isLoaded) return null;

  return (
    <WeightContext.Provider
      value={{
        entries,
        addEntry,
        removeEntry,
        isLoaded,
      }}
    >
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
