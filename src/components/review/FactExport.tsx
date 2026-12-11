import { useState } from "react";
import { useConvex } from "convex/react";
import { Download } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { MAX_FILE_FACTS } from "../../../convex/review/factFile";
import { Button, Input } from "@/components/ui";
import { errorMessage } from "@/components/library/format";
import { exportFileName, serializeFactFile } from "@/lib/factFile";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/yaml" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export function FactExport() {
  const convex = useConvex();
  const [tag, setTag] = useState("");
  const [withSchedule, setWithSchedule] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const chosen = tag.trim() || undefined;
      const result = await convex.query(api.factFiles.exportFacts, {
        ...(chosen === undefined ? {} : { tag: chosen }),
        withSchedule,
      });
      download(exportFileName(chosen), serializeFactFile(result.facts));
      setMessage(
        result.truncated
          ? `The file has the first ${MAX_FILE_FACTS} Facts. Export one Tag at a time to get the rest.`
          : `Exported ${result.facts.length} Facts.`,
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="review-form">
      <span className="review-form-title">Export Facts</span>
      <Input
        value={tag}
        onChange={(e) => setTag(e.target.value)}
        placeholder="Tag (empty exports all Facts)"
        aria-label="Export Tag"
      />
      <label className="review-check">
        <input type="checkbox" checked={withSchedule} onChange={(e) => setWithSchedule(e.target.checked)} />
        Include the schedule of each Card
      </label>
      {error && <p className="review-error">{error}</p>}
      {message && <p role="status">{message}</p>}
      <Button icon={Download} loading={busy} onClick={() => void handleExport()}>
        Export file
      </Button>
    </div>
  );
}
