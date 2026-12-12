import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { Grade } from "../../convex/review/validators";
import { nowMs } from "../../convex/lib/time";
import { authClient } from "@/lib/auth-client";
import {
  addPending,
  flushPending,
  loadCache,
  loadPending,
  saveCache,
  savePending,
  withoutPending,
  type PendingReview,
  type QueueCache,
} from "@/lib/offlineReview";
import type { ReviewQueue } from "@/lib/review";

type Options = { online: boolean; queue: ReviewQueue | undefined };

export function useOfflineReview({ online, queue }: Options) {
  const { data: session } = authClient.useSession();
  const userId = session?.user.id;
  const replay = useMutation(api.reviewReplay.replay);
  const [pending, setPending] = useState<PendingReview[]>([]);
  const [cache, setCache] = useState<QueueCache | null>(null);
  const pendingRef = useRef<PendingReview[]>([]);
  const flushing = useRef(false);

  const commit = useCallback(
    (next: PendingReview[]) => {
      pendingRef.current = next;
      setPending(next);
      if (userId) savePending(localStorage, userId, next);
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return;
    const stored = loadPending(localStorage, userId);
    pendingRef.current = stored;
    setPending(stored);
    setCache(loadCache(localStorage, userId));
  }, [userId]);

  useEffect(() => {
    if (!userId || !online || !queue) return;
    const next = { queue };
    setCache(next);
    saveCache(localStorage, userId, next);
  }, [userId, online, queue]);

  useEffect(() => {
    if (!userId || !online || pending.length === 0 || flushing.current) return;
    flushing.current = true;
    const sent = pendingRef.current;
    void flushPending(sent, (reviews) => replay({ reviews })).then((rest) => {
      flushing.current = false;
      const added = pendingRef.current.filter((review) => !sent.includes(review));
      commit([...rest, ...added]);
    });
  }, [userId, online, pending.length, replay, commit]);

  const gradeOffline = useCallback(
    (cardId: Id<"cards">, grade: Grade, reviewedAt: number = nowMs()): boolean => {
      const next = addPending(pendingRef.current, { cardId, grade, reviewedAt });
      if (!next) return false;
      commit(next);
      return true;
    },
    [commit],
  );

  const source = online ? queue : cache?.queue;
  const visible = useMemo(() => (source ? withoutPending(source, pending) : undefined), [source, pending]);
  return { queue: visible, pendingCount: pending.length, gradeOffline };
}
