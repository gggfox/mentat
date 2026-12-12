import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { Flame, PartyPopper } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Grade } from "../../../convex/review/validators";
import { nowMs } from "../../../convex/lib/time";
import { EmptyState } from "@/components/EmptyState";
import { ScreenHeader } from "@/components/ScreenHeader";
import { errorMessage } from "@/components/library/format";
import { AddFactForm } from "@/components/review/AddFactForm";
import { CardView } from "@/components/review/CardView";
import { FactExport } from "@/components/review/FactExport";
import { FactImport } from "@/components/review/FactImport";
import { OfflineNotice } from "@/components/review/OfflineNotice";
import { useOfflineReview } from "@/hooks/useOfflineReview";
import { gradeOrTimeout, OfflineMessage } from "@/lib/offlineReview";
import { buildQueue, queueTags } from "@/lib/review";
import "@/components/review/review.css";

export const Route = createFileRoute("/_tabs/review")({
  component: ReviewScreen,
});

const DAY_START_REFRESH_MS = 5 * 60 * 1000;

function localDayStart(): number {
  const date = new Date();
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

function ReviewScreen() {
  const dayStart = useDayStart();
  const online = useOnline();
  const tzOffsetMinutes = useMemo(() => new Date().getTimezoneOffset(), []);
  const serverQueue = useQuery(api.cards.due, { dayStart });
  const offline = useOfflineReview({ online, queue: serverQueue });
  const queue = offline.queue;
  const streak = useQuery(api.reviews.streak, { tzOffsetMinutes });
  const grade = useMutation(api.cards.grade);
  const pause = useMutation(api.cards.pause);
  const reset = useMutation(api.cards.reset);
  const removeFact = useMutation(api.facts.remove);

  const [tag, setTag] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tags = useMemo(() => (queue ? queueTags(queue) : []), [queue]);
  const cards = useMemo(() => (queue ? buildQueue(queue, tag) : []), [queue, tag]);
  const current = cards[0];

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

  const cardId = current?.cardId;
  const factId = current?.factId;
  const handleGrade = useCallback(
    (value: Grade) => {
      if (!cardId) return;
      if (!online) {
        setError(offline.gradeOffline(cardId, value) ? null : OfflineMessage.Full);
        return;
      }
      const clickedAt = nowMs();
      void run(async () => {
        const outcome = await gradeOrTimeout(() => grade({ id: cardId, grade: value }));
        if (outcome === "timeout" && !offline.gradeOffline(cardId, value, clickedAt))
          throw new Error(OfflineMessage.Full);
      });
    },
    [cardId, grade, run, online, offline.gradeOffline],
  );

  return (
    <div className="screen">
      <ScreenHeader title="Review" />
      <div className="scroll-area">
        <div className="review-column">
          <OfflineNotice online={online} pendingCount={offline.pendingCount} />
          <div className="review-toolbar">
            <span className="review-streak" title="Days in a row with a Review">
              <Flame size={18} aria-hidden />
              {streak ?? 0} {streak === 1 ? "day" : "days"}
            </span>
            {queue && <span>{cards.length} left</span>}
            <select
              className="review-tag-select"
              aria-label="Filter by Tag"
              value={tag ?? ""}
              onChange={(event) => setTag(event.target.value || null)}
            >
              <option value="">All Tags</option>
              {tags.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {error && <p className="review-error">{error}</p>}

          {current ? (
            <CardView
              key={current.cardId}
              card={current}
              busy={busy}
              offline={!online}
              onGrade={handleGrade}
              onPause={() => void run(() => pause({ id: current.cardId }))}
              onReset={() => {
                if (!window.confirm("Make this Card new again? Its Reviews stay.")) return;
                void run(() => reset({ id: current.cardId }));
              }}
              onDeleteFact={() => {
                if (!factId) return;
                if (!window.confirm("Delete this Fact with all its Cards and Reviews? You cannot undo this.")) return;
                void run(() => removeFact({ id: factId }));
              }}
            />
          ) : (
            queue && (
              <div className="review-done">
                <EmptyState
                  icon={PartyPopper}
                  title="Done for today"
                  subtitle={
                    tag ? "No Cards are due with this Tag." : `Streak: ${streak ?? 0} ${streak === 1 ? "day" : "days"}.`
                  }
                />
              </div>
            )
          )}

          <span className="review-form-title">Add a Fact</span>
          <AddFactForm />
          <FactImport />
          <FactExport />
        </div>
      </div>
    </div>
  );
}
