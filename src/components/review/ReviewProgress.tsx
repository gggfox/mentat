const MAX_SEGMENTS = 24;

type ReviewProgressProps = { done: number; left: number };

export function ReviewProgress({ done, left }: Readonly<ReviewProgressProps>) {
  const total = done + left;
  const segments = Math.min(total, MAX_SEGMENTS);
  const lit = total === 0 ? 0 : Math.round((done / total) * segments);
  return (
    <div
      className="review-progress"
      role="progressbar"
      aria-label="Cards graded"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={`${done} of ${total} Cards graded`}
    >
      {Array.from({ length: segments }, (_, index) => ({ id: `segment-${index}`, on: index < lit })).map((segment) => (
        <i key={segment.id} className={segment.on ? "on" : undefined} />
      ))}
    </div>
  );
}
