import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FileUp, Upload } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import { IMPORT_BATCH_SIZE } from "../../../convex/review/factFile";
import { Button } from "@/components/ui";
import { errorMessage } from "@/components/library/format";
import {
  FactFileMessage,
  inBatches,
  MAX_FILE_CHARS,
  parseFactFile,
  summarizeImport,
  type ParsedFactFile,
} from "@/lib/factFile";

const MAX_SHOWN_INVALID = 20;

type Loaded = { name: string; parsed: ParsedFactFile };

function ImportPreview({ loaded, onImported }: Readonly<{ loaded: Loaded; onImported: (text: string) => void }>) {
  const importFacts = useMutation(api.factFiles.importFacts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = loaded.parsed;
  const facts = parsed.ok ? parsed.facts : [];
  const statuses = useQuery(api.factFiles.previewImport, parsed.ok ? { facts } : "skip");
  const summary = useMemo(
    () => (statuses && parsed.ok ? summarizeImport(statuses, parsed.invalid.length) : null),
    [statuses, parsed],
  );

  if (!parsed.ok)
    return (
      <p className="review-error" role="alert">
        {parsed.error}
      </p>
    );

  const handleImport = async () => {
    setBusy(true);
    setError(null);
    try {
      const total = { created: 0, updated: 0, unchanged: 0 };
      for (const batch of inBatches(facts, IMPORT_BATCH_SIZE)) {
        const counts = await importFacts({ facts: batch });
        total.created += counts.created;
        total.updated += counts.updated;
        total.unchanged += counts.unchanged;
      }
      onImported(
        `Imported ${loaded.name}: ${total.created} new, ${total.updated} changed, ${total.unchanged} unchanged.`,
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const writes = summary ? summary.created + summary.changed : 0;
  return (
    <div className="review-import-preview">
      {summary ? (
        <ul aria-label="Import preview">
          <li>{summary.created} new</li>
          <li>{summary.changed} changed</li>
          <li>{summary.unchanged} unchanged</li>
          <li>{summary.invalid} invalid</li>
        </ul>
      ) : (
        <p role="status">Checking the file...</p>
      )}
      {parsed.invalid.length > 0 && (
        <ul className="review-error" aria-label="Invalid Facts">
          {parsed.invalid.slice(0, MAX_SHOWN_INVALID).map((item) => (
            <li key={item.position}>
              Fact {item.position}
              {item.id ? ` (${item.id})` : ""}: {item.message}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="review-error">{error}</p>}
      <Button icon={Upload} disabled={writes === 0} loading={busy} onClick={() => void handleImport()}>
        Import {writes} Facts
      </Button>
    </div>
  );
}

export function FactImport() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    setLoaded(null);
    setDone(null);
    setError(null);
    if (!file) return;
    if (file.size > MAX_FILE_CHARS) {
      setError(FactFileMessage.TooLarge);
      return;
    }
    setLoaded({ name: file.name, parsed: parseFactFile(await file.text()) });
  };

  return (
    <section className="review-file-part" aria-labelledby="fact-import-title">
      <h3 id="fact-import-title">Import</h3>
      <p className="review-file-hint">Add or update Facts from a YAML file. You see a preview first.</p>
      <label className="review-file-pick">
        <input
          className="sr-only"
          type="file"
          accept=".yaml,.yml,text/yaml"
          aria-label="Facts file"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
        <FileUp size={18} aria-hidden />
        <span>{loaded ? loaded.name : "Choose a file"}</span>
      </label>
      {error && <p className="review-error">{error}</p>}
      {loaded && (
        <ImportPreview
          key={loaded.name}
          loaded={loaded}
          onImported={(text) => {
            setLoaded(null);
            setDone(text);
          }}
        />
      )}
      {done && <p role="status">{done}</p>}
    </section>
  );
}
