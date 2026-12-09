import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { MarkdownView } from "@/components/editor/MarkdownView";
import {
  GRADE_BUTTONS,
  isTypingTarget,
  multipleChoiceKeyAction,
  preselectedGrade,
  shuffleChoices,
  type MultipleChoice,
  type QueueCard,
} from "@/lib/review";
import type { Grade } from "../../../convex/review/validators";

type MultipleChoiceBodyProps = {
  card: QueueCard;
  multipleChoice: MultipleChoice;
  busy: boolean;
  onGrade: (grade: Grade) => void;
};

/** The body of a Multiple choice Card. The Choices have a new order each time this mounts. */
export function MultipleChoiceBody({
  card,
  multipleChoice,
  busy,
  onGrade,
}: Readonly<MultipleChoiceBodyProps>) {
  const { explanation } = multipleChoice;
  const [shuffled] = useState(() => shuffleChoices(multipleChoice));
  const [picked, setPicked] = useState<number | null>(null);
  const [selected, setSelected] = useState<Grade | null>(null);

  const answered = picked !== null;
  const correct = picked === shuffled.answerIndex;

  const pick = (index: number) => {
    setPicked(index);
    setSelected(preselectedGrade(index === shuffled.answerIndex));
  };

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.target instanceof HTMLButtonElement && event.key === "Enter") return;
      const action = multipleChoiceKeyAction(event.key, answered, shuffled.choices.length);
      if (!action) return;
      event.preventDefault();
      if (action.type === "pick") pick(action.index);
      else if (busy) return;
      else if (action.type === "grade") onGrade(action.grade);
      else if (selected) onGrade(selected);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  return (
    <>
      <div className="review-side">
        <span className="review-side-label">Question</span>
        <MarkdownView source={card.prompt} />
      </div>
      <ol className="review-choices">
        {shuffled.choices.map((choice, index) => {
          const isAnswer = answered && index === shuffled.answerIndex;
          const isWrongPick = answered && index === picked && !correct;
          const state = isAnswer ? "correct" : isWrongPick ? "wrong" : "idle";
          return (
            <li key={index}>
              <button
                type="button"
                className={`review-choice review-choice-${state}`}
                disabled={answered}
                onClick={() => pick(index)}
              >
                <kbd>{index + 1}</kbd>
                <MarkdownView source={choice} />
                {isAnswer && <span className="review-choice-mark">Correct</span>}
                {isWrongPick && <span className="review-choice-mark">Your answer</span>}
              </button>
            </li>
          );
        })}
      </ol>
      {answered && (
        <div className="review-side review-back" role="status">
          <span className="review-side-label">{correct ? "Correct" : "Wrong"}</span>
          {explanation && <MarkdownView source={explanation} />}
        </div>
      )}
      {answered && (
        <div className="review-grades">
          {GRADE_BUTTONS.map(({ key, grade, label }) => (
            <Button
              key={grade}
              variant={grade === selected ? "primary" : grade === "again" ? "danger" : "secondary"}
              size="lg"
              disabled={busy}
              aria-pressed={grade === selected}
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
