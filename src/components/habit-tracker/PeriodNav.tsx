import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import { IconButton } from "@/components/ui";

type PeriodNavProps = {
  unit: "year" | "month" | "week";
  title: string;
  onPrev: () => void;
  onNext: () => void;
};

export function PeriodNav({ unit, title, onPrev, onNext }: Readonly<PeriodNavProps>) {
  return (
    <div className="habit-nav">
      <IconButton icon={ChevronLeft} label={`Previous ${unit}`} size={20} tone="strong" onClick={onPrev} />
      <h2 className="habit-nav-title" aria-live="polite">
        {title}
      </h2>
      <IconButton icon={ChevronRight} label={`Next ${unit}`} size={20} tone="strong" onClick={onNext} />
    </div>
  );
}
