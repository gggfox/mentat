import { GRADE_BUTTONS } from "@/lib/review";
import type { Grade } from "../../../convex/review/validators";
import { GradeDiamond } from "./GradeDiamond";

type GradeButtonsProps = {
  busy: boolean;
  onGrade: (grade: Grade) => void;
  selected?: Grade | null;
};

export function GradeButtons({ busy, onGrade, selected = null }: Readonly<GradeButtonsProps>) {
  return (
    <fieldset className="review-grades" aria-label="How well did you know it?">
      {GRADE_BUTTONS.map(({ key, grade, label }) => (
        <button
          key={grade}
          type="button"
          className="review-grade"
          disabled={busy}
          aria-pressed={selected === null ? undefined : grade === selected}
          onClick={() => onGrade(grade)}
        >
          <GradeDiamond grade={grade} />
          <b>{label}</b>
          <kbd>{key}</kbd>
        </button>
      ))}
    </fieldset>
  );
}
