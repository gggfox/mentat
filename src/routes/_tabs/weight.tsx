import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Scale } from "lucide-react";
import { useWeight } from "@/context/WeightContext";
import { ExpandButton, Expander, Panel, TitleBar, UndoRow, useUndoableRemove } from "@/components/ui";
import { HistoryRow } from "@/components/weight/HistoryRow";
import { LogPanel } from "@/components/weight/LogPanel";
import { useWeightUnit } from "@/components/weight/useWeightUnit";
import { WeightChart } from "@/components/weight/WeightChart";
import { WeightStats } from "@/components/weight/WeightStats";
import { chartPoints, inUnit, newestFirst, summarize } from "@/components/weight/weightView";
import { formatWeight } from "@/lib/weightUnits";
import "@/components/weight/weight.css";

const LOG_ID = "weight-log";

export const Route = createFileRoute("/_tabs/weight")({
  component: WeightScreen,
});

function WeightScreen() {
  const { entries, addEntry, updateEntry, removeEntry } = useWeight();
  const [unit, changeUnit] = useWeightUnit();
  const undo = useUndoableRemove<string>(removeEntry);
  const [openId, setOpenId] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);

  const visible = entries.filter((entry) => !undo.isPending(entry.localId));
  const summary = summarize(visible, unit);
  const points = chartPoints(visible, unit);

  return (
    <div className="screen">
      <div className="scroll-area page-width weight-page">
        <TitleBar
          title="Weight"
          meta={
            <ExpandButton
              controls={LOG_ID}
              open={logging}
              onToggle={() => setLogging((value) => !value)}
              icon={Plus}
              variant="primary"
              size="sm"
            >
              Log
            </ExpandButton>
          }
        />

        <Expander id={LOG_ID} open={logging} label="Log weight">
          <LogPanel
            active={logging}
            unit={unit}
            onUnitChange={changeUnit}
            onSave={(saved) => {
              addEntry(saved.weight, saved.unit);
              changeUnit(saved.unit);
              setLogging(false);
            }}
          />
        </Expander>

        {summary && (
          <Panel className="weight-summary">
            <WeightStats summary={summary} unit={unit} />
          </Panel>
        )}

        {points.length >= 2 && (
          <Panel>
            <h2 className="ui-label">Progress</h2>
            <WeightChart points={points} unit={unit} />
          </Panel>
        )}

        {entries.length === 0 && (
          <div className="weight-empty">
            <Scale size={72} aria-hidden />
            <h2>No Entries Yet</h2>
            <p>Press Log above to add your first weight.</p>
          </div>
        )}

        {entries.length > 0 && (
          <section aria-labelledby="weight-history">
            <h2 className="ui-label" id="weight-history">
              History · {visible.length} logged
            </h2>
            <ul className="weight-list">
              {newestFirst(entries).map((entry) =>
                undo.isPending(entry.localId) ? (
                  <li key={entry.localId} className="weight-undo">
                    <UndoRow
                      label={undo.pending.find((item) => item.key === entry.localId)?.label ?? "entry"}
                      onUndo={() => undo.undo(entry.localId)}
                    />
                  </li>
                ) : (
                  <HistoryRow
                    key={entry.localId}
                    entry={entry}
                    displayUnit={unit}
                    open={openId === entry.localId}
                    onToggle={(localId) => setOpenId(openId === localId ? null : localId)}
                    onSave={(localId, saved) => {
                      updateEntry(localId, saved.weight, saved.unit);
                      setOpenId(null);
                    }}
                    onRemove={(localId) => {
                      setOpenId(null);
                      undo.remove(localId, formatWeight(inUnit(entry, unit), unit));
                    }}
                  />
                ),
              )}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
