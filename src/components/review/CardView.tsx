import { useEffect, useState } from "react";
import { Pause, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui";
import { Markdown } from "./Markdown";
import {
  GRADE_BUTTONS,
  reviewKeyAction,
  type QueueCard,
} from "@/lib/review";
import type { Grade } from "../../../convex/review/validators";

type CardViewProps = {
  card: QueueCard;
  busy: boolean;
  onGrade: (grade: Grade) => void;
  onPause: () => void;
  onReset: () => void;
  onDeleteFact: () => void;
};

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/** One Card. The Back shows after a tap or a key press. Render it with `key={cardId}`. */
export function CardView({
  card,
  busy,
  onGrade,
  onPause,
  onReset,
  onDeleteFact,
}: Readonly<CardViewProps>) {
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
    <div className="review-card">
      <div className="review-side">
        <span className="review-side-label">Front</span>
        <Markdown source={card.prompt} />
      </div>
      {revealed ? (
        <div className="review-side review-back">
          <span className="review-side-label">Back</span>
          <Markdown source={card.answer} />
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
      <div className="review-actions">
        <Button variant="ghost" size="sm" icon={Pause} onClick={onPause}>
          Pause
        </Button>
        <Button variant="ghost" size="sm" icon={RotateCcw} onClick={onReset}>
          Reset schedule
        </Button>
        <Button variant="danger" size="sm" icon={Trash2} onClick={onDeleteFact}>
          Delete Fact
        </Button>
      </div>
    </div>
  );
}
