import { useEffect, useState, type ReactNode } from "react";
import { Pause, RotateCcw, Trash2 } from "@/components/ui/icons";
import { Button, HoldToRemove, Panel } from "@/components/ui";
import { MarkdownView } from "@/components/editor/MarkdownView";
import { SourceEditor } from "./FactSource";
import { GradeButtons } from "./GradeButtons";
import { MultipleChoiceBody } from "./MultipleChoiceBody";
import { isTypingTarget, reviewKeyAction, type QueueCard } from "@/lib/review";
import type { Grade } from "../../../convex/review/validators";

type CardViewProps = {
  card: QueueCard;
  position: number;
  total: number;
  busy: boolean;
  offline?: boolean;
  onGrade: (grade: Grade) => void;
  onPause: () => void;
  onReset: () => void;
  onDeleteFact: () => void;
};

type BodyProps = {
  card: QueueCard;
  busy: boolean;
  onGrade: (grade: Grade) => void;
  back?: ReactNode;
};

function BasicBody({ card, busy, onGrade, back }: Readonly<BodyProps>) {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.target instanceof HTMLButtonElement && event.key === "Enter") return;
      const action = reviewKeyAction(event.key, revealed);
      if (!action) return;
      event.preventDefault();
      if (action.type === "reveal") setRevealed(true);
      else if (!busy) onGrade(action.grade);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [revealed, busy, onGrade]);

  return (
    <>
      <div className="review-side review-front">
        <span className="review-sr">Front</span>
        <MarkdownView source={card.prompt} />
      </div>
      {revealed ? (
        <div className="review-side review-back">
          <span className="review-tag">Answer</span>
          <MarkdownView source={card.answer} />
          {back}
        </div>
      ) : (
        <Button size="lg" fullWidth onClick={() => setRevealed(true)}>
          Show answer
        </Button>
      )}
      {revealed && <GradeButtons busy={busy} onGrade={onGrade} />}
    </>
  );
}

/** One Card. The Back shows after a tap or a key press. Render it with `key={cardId}`. */
export function CardView({
  card,
  position,
  total,
  busy,
  offline = false,
  onGrade,
  onPause,
  onReset,
  onDeleteFact,
}: Readonly<CardViewProps>) {
  const back = <SourceEditor factId={card.factId} source={card.source} offline={offline} />;
  return (
    <Panel className="review-card">
      <div className="review-card-head">
        <span>
          Card {position} of {total}
        </span>
        {card.tags.length > 0 && <span className="review-card-tags">{card.tags.join(" · ")}</span>}
      </div>
      {card.multipleChoice ? (
        <MultipleChoiceBody
          card={card}
          multipleChoice={card.multipleChoice}
          busy={busy}
          onGrade={onGrade}
          back={back}
        />
      ) : (
        <BasicBody card={card} busy={busy} onGrade={onGrade} back={back} />
      )}
      <div className="review-actions">
        <Button variant="ghost" size="sm" icon={Pause} disabled={offline} onClick={onPause}>
          Pause
        </Button>
        <Button variant="ghost" size="sm" icon={RotateCcw} disabled={offline} onClick={onReset}>
          Reset schedule
        </Button>
      </div>
      {offline ? (
        <Button variant="secondary" size="sm" icon={Trash2} disabled>
          Delete Fact
        </Button>
      ) : (
        <HoldToRemove name="this Fact with all its Cards and Reviews" onRemove={onDeleteFact}>
          Hold to delete Fact
        </HoldToRemove>
      )}
    </Panel>
  );
}
