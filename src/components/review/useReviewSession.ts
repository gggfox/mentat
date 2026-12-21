import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { Grade } from "../../../convex/review/validators";
import { nowMs, toDate } from "../../../convex/lib/time";
import { errorMessage } from "@/components/library/format";
import { useDialog, useUndoableRemove } from "@/components/ui";
import { useOfflineReview } from "@/hooks/useOfflineReview";
import { gradeOrTimeout, OfflineMessage } from "@/lib/offlineReview";
import { buildQueue, queueTags } from "@/lib/review";

const DAY_START_REFRESH_MS = 5 * 60 * 1000;

function localDayStart(): number {
  const date = toDate(nowMs());
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function useDayStart(): number {
  const [dayStart, setDayStart] = useState(localDayStart);
  useEffect(() => {
    const timer = setInterval(() => setDayStart(localDayStart()), DAY_START_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  return dayStart;
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

type Run = (action: () => Promise<unknown>) => Promise<void>;

function useFactRemoval(run: Run) {
  const removeFact = useMutation(api.facts.remove);
  const [gone, setGone] = useState<ReadonlySet<Id<"facts">>>(new Set());
  const commit = useCallback(
    (id: Id<"facts">) => {
      setGone((ids) => new Set(ids).add(id));
      void run(async () => {
        try {
          await removeFact({ id });
        } catch (e) {
          setGone((ids) => new Set([...ids].filter((other) => other !== id)));
          throw e;
        }
      });
    },
    [run, removeFact],
  );
  const removal = useUndoableRemove<Id<"facts">>(commit);
  const isHidden = useCallback(
    (id: Id<"facts">) => gone.has(id) || removal.pending.some((entry) => entry.key === id),
    [gone, removal.pending],
  );
  return { removal, isHidden };
}

export function useReviewSession() {
  const dayStart = useDayStart();
  const online = useOnline();
  const tzOffsetMinutes = useMemo(() => toDate(nowMs()).getTimezoneOffset(), []);
  const offline = useOfflineReview({ online, queue: useQuery(api.cards.due, { dayStart }) });
  const queue = offline.queue;
  const streak = useQuery(api.reviews.streak, { tzOffsetMinutes });
  const grade = useMutation(api.cards.grade);
  const pause = useMutation(api.cards.pause);
  const dialog = useDialog();
  const reset = useMutation(api.cards.reset);
  const { busy, error, setError, run } = useAction();
  const { removal, isHidden } = useFactRemoval(run);

  const [tag, setTagState] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const setTag = useCallback((next: string | null) => {
    setTagState(next);
    setDone(0);
  }, []);

  const tags = useMemo(() => (queue ? queueTags(queue) : []), [queue]);
  const cards = useMemo(
    () => (queue ? buildQueue(queue, tag).filter((card) => !isHidden(card.factId)) : []),
    [queue, tag, isHidden],
  );
  const current = cards[0];
  const cardId = current?.cardId;

  const handleGrade = useCallback(
    (value: Grade) => {
      if (!cardId) return;
      if (!online) {
        const saved = offline.gradeOffline(cardId, value);
        setError(saved ? null : OfflineMessage.Full);
        if (saved) setDone((count) => count + 1);
        return;
      }
      const clickedAt = nowMs();
      void run(async () => {
        const outcome = await gradeOrTimeout(() => grade({ id: cardId, grade: value }));
        if (outcome === "timeout" && !offline.gradeOffline(cardId, value, clickedAt))
          throw new Error(OfflineMessage.Full);
        setDone((count) => count + 1);
      });
    },
    [cardId, grade, run, setError, online, offline.gradeOffline],
  );

  return {
    online,
    pendingCount: offline.pendingCount,
    loaded: queue !== undefined,
    streak: streak ?? 0,
    tag,
    tags,
    setTag,
    cards,
    done,
    busy,
    error,
    pending: removal.pending,
    undo: removal.undo,
    handleGrade,
    pause: (id: Id<"cards">) => void run(() => pause({ id })),
    reset: (id: Id<"cards">) => {
      void dialog
        .confirm({ title: "Make this Card new again?", message: "Its Reviews stay.", confirmLabel: "Reset" })
        .then((ok) => {
          if (ok) void run(() => reset({ id }));
        });
    },
    deleteFact: (id: Id<"facts">) => removal.remove(id, "this Fact"),
  };
}
