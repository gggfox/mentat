import type { PriceChangeSummary } from "@/utils/priceChange";
import "./trip.css";

const MAX_SEGMENTS = 24;

interface TripStatusBarProps {
  itemCount: number;
  checkedCount: number;
  total: number;
  priceSummary?: PriceChangeSummary;
}

export function TripStatusBar({ itemCount, checkedCount, total, priceSummary }: Readonly<TripStatusBarProps>) {
  const segments = Math.min(itemCount, MAX_SEGMENTS);
  const lit = itemCount === 0 ? 0 : Math.round((checkedCount / itemCount) * segments);
  const marks = Array.from({ length: segments }, (_, id) => ({ id, on: id < lit }));

  return (
    <div className="trip-status">
      <div className="count">
        {checkedCount}
        <small>/{itemCount}</small>
        <span className="sr-only"> checked</span>
      </div>
      <div className="money">
        ${total.toFixed(2)}
        <small>total</small>
      </div>
      {priceSummary && (
        <div className="changes">
          <span>▲ {priceSummary.up} up</span>
          <span>▼ {priceSummary.down} down</span>
        </div>
      )}
      {segments > 0 && (
        <div className="segments" aria-hidden="true">
          {marks.map((mark) => (
            <i key={mark.id} className={mark.on ? "on" : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
