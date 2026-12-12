import { useEffect, useState } from "react";
import { Pause, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { MarkdownView } from "@/components/editor/MarkdownView";
import { MultipleChoiceBody } from "./MultipleChoiceBody";
import { GRADE_BUTTONS, isTypingTarget, reviewKeyAction, type QueueCard } from "@/lib/review";
import type { Grade } from "../../../convex/review/validators";

type CardViewProps = {
  card: QueueCard;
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
};

function BasicBody({ card, busy, onGrade }: Readonly<BodyProps>) {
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
      <div className="review-side">
        <span className="review-side-label">Front</span>
        <MarkdownView source={card.prompt} />
      </div>
      {revealed ? (
        <div className="review-side review-back">
          <span className="review-side-label">Back</span>
          <MarkdownView source={card.answer} />
        </div>
      ) : (
        <Button size="lg" fullWidth onClick={() => setRevealed(true)}>
          Show answer
        </Button>
      )}
      {revealed && (
        <div className="review-grades">
          {GRADE_BUTTONS.map(({ key, grade, label }) => (
            <Button
              key={grade}
              variant={grade === "again" ? "danger" : "secondary"}
              size="lg"
              disabled={busy}
              onClick={() => onGrade(grade)}
            >
              {label}
              <kbd>{key}</kbd>
            </Button>
          ))}
        </div>
      )}
    </>
  );
}

/** One Card. The Back shows after a tap or a key press. Render it with `key={cardId}`. */
export function CardView({
  card,
  busy,
  offline = false,
  onGrade,
  onPause,
  onReset,
  onDeleteFact,
}: Readonly<CardViewProps>) {
  return (
    <div className="review-card">
      {card.multipleChoice ? (
        <MultipleChoiceBody card={card} multipleChoice={card.multipleChoice} busy={busy} onGrade={onGrade} />
      ) : (
        <BasicBody card={card} busy={busy} onGrade={onGrade} />
      )}
      <div className="review-actions">
        <Button variant="ghost" size="sm" icon={Pause} disabled={offline} onClick={onPause}>
          Pause
        </Button>
        <Button variant="ghost" size="sm" icon={RotateCcw} disabled={offline} onClick={onReset}>
          Reset schedule
        </Button>
        <Button variant="danger" size="sm" icon={Trash2} disabled={offline} onClick={onDeleteFact}>
          Delete Fact
        </Button>
      </div>
    </div>
  );
}
