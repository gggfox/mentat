import { useId } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import { UsageKind } from "../../../convex/library/usage";

type Summary = FunctionReturnType<typeof api.usage.summary>;

const KIND_LABEL: Record<UsageKind, string> = {
  [UsageKind.Indexing]: "Index",
  [UsageKind.Search]: "Search",
  [UsageKind.Tagging]: "Tags",
  [UsageKind.Vision]: "Picture",
  [UsageKind.FactProposals]: "Facts",
  [UsageKind.FactTagging]: "Fact Tags",
};
type Totals = Summary["indexing"];

/**
 * It is closed by default, so that it does not push the Documents down.
 */
export function UsagePanel() {
  const summary = useQuery(api.usage.summary);
  const captionId = useId();
  if (!summary) return null;

  const all = [summary.indexing, summary.search, summary.tagging, summary.vision, summary.review];
  const totalCost = all.reduce((sum, totals) => sum + totals.costUsd, 0);
  const estimate = all.some((totals) => totals.costIsEstimate);

  return (
    <details className="library-usage">
      <summary>
        <span>Usage</span>
        <span className="library-usage-total">
          {formatCost(totalCost, estimate)} total
        </span>
      </summary>

      <div className="library-usage-body">
        <div className="library-usage-tiles">
          <TotalsTile title="Indexing" unit="runs" totals={summary.indexing} />
          <TotalsTile title="Search" unit="searches" totals={summary.search} />
          <TotalsTile title="Tags" unit="selections" totals={summary.tagging} />
          <TotalsTile title="Pictures" unit="descriptions" totals={summary.vision} />
          <TotalsTile title="Review LLM" unit="calls" totals={summary.review} />
        </div>

        {summary.recent.length === 0 ? (
          <p className="library-usage-empty">
            No indexing runs, searches, or Tag selections yet.
          </p>
        ) : (
          <div
            className="library-usage-table-wrapper"
            role="region"
            aria-labelledby={captionId}
            tabIndex={0}
          >
            <table className="library-usage-table">
              <caption id={captionId}>
                The newest {summary.recent.length} events
              </caption>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">When</th>
                  <th scope="col">Tokens</th>
                  <th scope="col">Cost</th>
                  <th scope="col">Time</th>
                  <th scope="col">Chunks</th>
                </tr>
              </thead>
              <tbody>
                {summary.recent.map((event) => (
                  <tr key={event._id}>
                    <th scope="row" title={event.label}>
                      <span className={`library-usage-kind ${event.kind}`}>
                        {KIND_LABEL[event.kind]}
                      </span>
                      <span className="library-usage-label">{event.label}</span>
                    </th>
                    <td>{formatDateTime(event._creationTime)}</td>
                    <td>{event.tokens.toLocaleString("en-US")}</td>
                    <td>{formatCost(event.costUsd, event.costIsEstimate)}</td>
                    <td title={`Model: ${formatMs(event.embedMs)}`}>
                      {formatMs(event.totalMs)}
                    </td>
                    <td>
                      {event.chunkCount}
                      {event.topScore !== undefined &&
                        ` · top ${event.topScore.toFixed(2)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </details>
  );
}

function TotalsTile({
  title,
  unit,
  totals,
}: Readonly<{ title: string; unit: string; totals: Totals }>) {
  return (
    <div className="library-usage-tile">
      <div className="library-usage-tile-title">{title}</div>
      <div className="library-usage-tile-value">
        {formatCost(totals.costUsd, totals.costIsEstimate)}
      </div>
      <dl>
        <dt>{unit}</dt>
        <dd>{totals.count}</dd>
        <dt>tokens</dt>
        <dd>{totals.tokens.toLocaleString("en-US")}</dd>
        <dt>average time</dt>
        <dd>{totals.count ? formatMs(totals.averageTotalMs) : "–"}</dd>
      </dl>
    </div>
  );
}

const CENTS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const SMALL = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumSignificantDigits: 2,
});

/** Shows a small cost with 2 significant digits, for example "$0.000062". */
function formatCost(usd: number, estimate: boolean): string {
  const text = usd === 0 ? "$0" : usd >= 0.01 ? CENTS.format(usd) : SMALL.format(usd);
  return estimate ? `≈${text}` : text;
}

const DATE_TIME = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** A short date with the time of day, for example "Nov 23, 4:33 PM". */
function formatDateTime(timestamp: number): string {
  return DATE_TIME.format(timestamp);
}

function formatMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}
