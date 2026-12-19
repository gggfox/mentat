import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createUndoQueue, type PendingRemoval, type UndoQueue } from "./undoQueue";

export type UndoableRemove<K extends string> = {
  pending: readonly PendingRemoval<K>[];
  isPending: (key: K) => boolean;
  remove: (key: K, label: string) => void;
  undo: (key: K) => void;
};

export function useUndoableRemove<K extends string>(commit: (key: K) => void): UndoableRemove<K> {
  const [pending, setPending] = useState<readonly PendingRemoval<K>[]>([]);
  const queue = useRef<UndoQueue<K> | null>(null);
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    const created = createUndoQueue<K>({
      setTimer: (callback, ms) => window.setTimeout(callback, ms),
      clearTimer: (id) => window.clearTimeout(id),
      commit: (key) => commitRef.current(key),
      onChange: setPending,
    });
    queue.current = created;
    const flush = () => created.flush();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      created.flush();
      queue.current = null;
    };
  }, []);

  const keys = useMemo(() => new Set(pending.map((entry) => entry.key)), [pending]);
  const isPending = useCallback((key: K) => keys.has(key), [keys]);
  const remove = useCallback((key: K, label: string) => queue.current?.remove(key, label), []);
  const undo = useCallback((key: K) => queue.current?.undo(key), []);

  return { pending, isPending, remove, undo };
}
