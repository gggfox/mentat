export const UNDO_MS = 6000;
export const MAX_PENDING = 50;

export type PendingRemoval<K extends string> = { key: K; label: string };

export type UndoDeps<K extends string> = {
  windowMs?: number;
  setTimer: (callback: () => void, ms: number) => number;
  clearTimer: (id: number) => void;
  commit: (key: K) => void;
  onChange: (pending: readonly PendingRemoval<K>[]) => void;
};

export type UndoQueue<K extends string> = {
  remove: (key: K, label: string) => void;
  undo: (key: K) => void;
  flush: () => void;
};

export function createUndoQueue<K extends string>(deps: UndoDeps<K>): UndoQueue<K> {
  const windowMs = deps.windowMs ?? UNDO_MS;
  const pending = new Map<K, { label: string; timer: number }>();

  const emit = () => deps.onChange([...pending].map(([key, value]) => ({ key, label: value.label })));

  const commit = (key: K) => {
    const entry = pending.get(key);
    if (!entry) return;
    deps.clearTimer(entry.timer);
    pending.delete(key);
    deps.commit(key);
    emit();
  };

  return {
    remove(key, label) {
      if (pending.has(key)) return;
      if (pending.size >= MAX_PENDING) {
        const oldest = pending.keys().next();
        if (!oldest.done) commit(oldest.value);
      }
      const timer = deps.setTimer(() => commit(key), windowMs);
      pending.set(key, { label, timer });
      emit();
    },
    undo(key) {
      const entry = pending.get(key);
      if (!entry) return;
      deps.clearTimer(entry.timer);
      pending.delete(key);
      emit();
    },
    flush() {
      for (const key of [...pending.keys()]) commit(key);
    },
  };
}
