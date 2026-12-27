import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Button } from "@/components/ui";
import { FileUp, Upload } from "@/components/ui/icons";
import type { ImportItem, ImportOutcome } from "@/lib/bookmarkImport";
import { bookmarkError, importSummary } from "@/lib/bookmarks";

type Loaded = { name: string; items: ImportItem[] };

export function ImportResult({ outcome, total }: Readonly<{ outcome: ImportOutcome; total: number }>) {
  if (outcome.failure === null) {
    return (
      <p className="bm-note" role="status">
        Import complete: {importSummary(outcome.counts)}.
      </p>
    );
  }
  return (
    <p className="bm-error" role="alert">
      The import stopped after {outcome.sent} of {total} links: {bookmarkError(outcome.failure)}. Before the stop:{" "}
      {importSummary(outcome.counts)}. You can import the same file again. It adds no link two times.
    </p>
  );
}

export function ImportPanel() {
  const importBatch = useMutation(api.bookmarks.imports.importBatch);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const [done, setDone] = useState<{ outcome: ImportOutcome; total: number } | null>(null);

  const handleFile = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = "";
    setLoaded(null);
    setError(null);
    setDone(null);
    if (!file) return;
    try {
      const { readBookmarkFile } = await import("@/lib/bookmarkImport");
      const parsed = await readBookmarkFile(file);
      if (parsed.ok) setLoaded({ name: file.name, items: parsed.items });
      else setError(parsed.error);
    } catch (e) {
      setError(bookmarkError(e));
    }
  };

  const handleImport = async ({ items }: Loaded) => {
    setSent(0);
    const { importInBatches } = await import("@/lib/bookmarkImport");
    const outcome = await importInBatches(items, importBatch, (progress) => setSent(progress.sent));
    setDone({ outcome, total: items.length });
    setLoaded(null);
    setSent(null);
  };

  return (
    <div className="bm-import">
      <p className="bm-note">
        Export the bookmarks of Chrome, Zen or Safari as an HTML file. Then choose the file. The folders stay.
      </p>
      <label className="bm-file">
        <input
          className="sr-only"
          type="file"
          accept=".html,.htm,text/html"
          aria-label="Bookmark export file"
          disabled={sent !== null}
          onChange={(event) => void handleFile(event.currentTarget)}
        />
        <FileUp size={18} aria-hidden />
        <span>{loaded ? loaded.name : "Choose a file"}</span>
      </label>
      {error && (
        <p className="bm-error" role="alert">
          {error}
        </p>
      )}
      {loaded && sent !== null && (
        <p className="bm-note" role="status">
          Imported {sent} of {loaded.items.length} links…
        </p>
      )}
      {loaded && (
        <Button icon={Upload} loading={sent !== null} onClick={() => void handleImport(loaded)}>
          Import {loaded.items.length} links
        </Button>
      )}
      {done && <ImportResult {...done} />}
    </div>
  );
}
