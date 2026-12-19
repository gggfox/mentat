import type { Grade } from "../../../convex/review/validators";

const RINGS: Record<Grade, number> = { again: 0, hard: 1, good: 2, easy: 3 };

const SIZES = ["M20 3L37 20 20 37 3 20z", "M20 9L31 20 20 31 9 20z", "M20 15L25 20 20 25 15 20z"] as const;

export function GradeDiamond({ grade }: Readonly<{ grade: Grade }>) {
  const rings = RINGS[grade];
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" focusable="false" className="review-diamond">
      <path
        d={SIZES[0]}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.4}
        strokeDasharray={rings === 0 ? "4 4" : undefined}
      />
      {rings >= 1 && <path d={SIZES[1]} fill="none" stroke="currentColor" strokeWidth={2.4} />}
      {rings >= 2 && <path d={SIZES[2]} fill="currentColor" stroke="currentColor" strokeWidth={2} />}
      {rings >= 3 && <path d="M20 5L35 20 20 35 5 20z" fill="color-mix(in srgb, currentColor 22%, transparent)" />}
    </svg>
  );
}
