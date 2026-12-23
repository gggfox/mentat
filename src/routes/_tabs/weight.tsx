import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Scale } from "@/components/ui/icons";
import { useWeight } from "@/context/WeightContext";
import {
  EmptyState,
  ExpandButton,
  Expander,
  Page,
  Panel,
  SectionHeading,
  UndoRow,
  useUndoableRemove,
} from "@/components/ui";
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
    <Page
      title="Weight"
      className="weight-page"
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
    >
      <Expander id={LOG_ID} open={logging} label="Log weight">
        <LogPanel
          active={logging}
          unit={unit}
          onUnitChange={changeUnit}
          onSave={(saved) => {
            addEntry(saved.weight, saved.unit, saved.recordedAt);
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
          <SectionHeading>Progress</SectionHeading>
          <WeightChart points={points} unit={unit} />
        </Panel>
      )}

      {entries.length === 0 && (
        <EmptyState icon={<Scale size={72} />} title="No Entries Yet">
          Press Log above to add your first weight.
        </EmptyState>
      )}

      {entries.length > 0 && (
        <section aria-labelledby="weight-history">
          <SectionHeading id="weight-history">History · {visible.length} logged</SectionHeading>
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
                    updateEntry(localId, saved.weight, saved.unit, saved.recordedAt);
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
    </Page>
  );
}
