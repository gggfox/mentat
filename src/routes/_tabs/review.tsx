import { createFileRoute } from "@tanstack/react-router";
import { Flame, Layers, PartyPopper, Plus } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { AddFactForm } from "@/components/review/AddFactForm";
import { CardView } from "@/components/review/CardView";
import { FactExport } from "@/components/review/FactExport";
import { FactImport } from "@/components/review/FactImport";
import { OfflineNotice } from "@/components/review/OfflineNotice";
import { ReviewProgress } from "@/components/review/ReviewProgress";
import { useReviewSession } from "@/components/review/useReviewSession";
import { Button, Panel, TitleBar, UndoRow } from "@/components/ui";
import "@/components/review/review.css";

export const Route = createFileRoute("/_tabs/review")({
  component: ReviewScreen,
});

const ADD_FACT_ID = "add-fact";

function dayCount(count: number): string {
  return `${count} ${count === 1 ? "day" : "days"}`;
}

function goToAddFact() {
  const form = document.getElementById(ADD_FACT_ID);
  form?.scrollIntoView({ behavior: "auto", block: "start" });
  form?.focus();
}

type EmptyProps = { tag: string | null; done: number; streak: number };

function EmptyQueue({ tag, done, streak }: Readonly<EmptyProps>) {
  if (tag) {
    return <EmptyState icon={PartyPopper} title="Done for today" subtitle="No Cards are due with this Tag." />;
  }
  if (done > 0) {
    return <EmptyState icon={PartyPopper} title="Done for today" subtitle={`Streak: ${dayCount(streak)}.`} />;
  }
  return (
    <>
      <EmptyState
        icon={Layers}
        title="No Cards to review"
        subtitle="No Card is due now. Make a Card with the form below: it adds a Fact, and each Fact makes its Cards. You can also import a Facts file. An admin can propose Facts from a Document in the Library."
      />
      <Button icon={Plus} fullWidth onClick={goToAddFact}>
        Add a Fact
      </Button>
    </>
  );
}

function ReviewScreen() {
  const session = useReviewSession();
  const { cards, done, tag, streak } = session;
  const current = cards[0];

  return (
    <div className="screen">
      <div className="scroll-area">
        <div className="review-column">
          <TitleBar title="Review" meta={session.loaded ? `${cards.length} left` : undefined} />
          <OfflineNotice online={session.online} pendingCount={session.pendingCount} />
          {session.loaded && <ReviewProgress done={done} left={cards.length} />}
          <div className="review-toolbar">
            <span className="review-streak" title="Days in a row with a Review">
              <Flame size={18} aria-hidden />
              {dayCount(streak)}
            </span>
            <select
              className="review-select"
              aria-label="Filter by Tag"
              value={tag ?? ""}
              onChange={(event) => session.setTag(event.target.value || null)}
            >
              <option value="">All Tags</option>
              {session.tags.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {session.error && (
            <p className="review-error" role="alert">
              {session.error}
            </p>
          )}

          {session.pending.map((entry) => (
            <UndoRow key={entry.key} label={entry.label} onUndo={() => session.undo(entry.key)} />
          ))}

          {current ? (
            <CardView
              key={current.cardId}
              card={current}
              position={done + 1}
              total={done + cards.length}
              busy={session.busy}
              offline={!session.online}
              onGrade={session.handleGrade}
              onPause={() => session.pause(current.cardId)}
              onReset={() => session.reset(current.cardId)}
              onDeleteFact={() => session.deleteFact(current.factId)}
            />
          ) : (
            session.loaded && (
              <div className="review-done">
                <EmptyQueue tag={tag} done={done} streak={streak} />
              </div>
            )
          )}

          <Panel className="review-form" id={ADD_FACT_ID} tabIndex={-1}>
            <h2 className="review-form-title">Add a Fact</h2>
            <AddFactForm />
          </Panel>
          <FactImport />
          <FactExport />
        </div>
      </div>
    </div>
  );
}
