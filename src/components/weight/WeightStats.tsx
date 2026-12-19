import { formatWeight, type WeightUnit } from "@/lib/weightUnits";
import { formatChange, type WeightSummary } from "./weightView";
import "./weight.css";

type WeightStatsProps = { summary: WeightSummary; unit: WeightUnit };

export function WeightStats({ summary, unit }: Readonly<WeightStatsProps>) {
  return (
    <>
      <div className="weight-reading">
        <p className="big">
          {summary.latest.toFixed(1)}
          <sup>{unit}</sup>
        </p>
        {summary.change !== null && (
          <p className="delta">
            {formatChange(summary.change)} {unit}
            <small>since the entry before</small>
          </p>
        )}
      </div>
      <dl className="weight-stats">
        <div>
          <dt className="ui-label">Low</dt>
          <dd>{formatWeight(summary.low, unit)}</dd>
        </div>
        <div>
          <dt className="ui-label">High</dt>
          <dd>{formatWeight(summary.high, unit)}</dd>
        </div>
        <div>
          <dt className="ui-label">Average</dt>
          <dd>{formatWeight(summary.average, unit)}</dd>
        </div>
      </dl>
    </>
  );
}
