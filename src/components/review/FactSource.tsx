import { useState } from "react";
import { useMutation } from "convex/react";
import { BookOpen, Check, ExternalLink, Pencil, X } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import {
  MAX_SOURCE_LOCATION_LENGTH,
  MAX_SOURCE_TITLE_LENGTH,
  MAX_SOURCE_URL_LENGTH,
  sourceNeedsUrl,
  type Source,
} from "../../../convex/review/source";
import { Button, Input } from "@/components/ui";
import { errorMessage } from "@/components/library/format";
import {
  fromSourceDraft,
  isSourceDraftComplete,
  locationHint,
  parseSourceKind,
  SOURCE_KIND_OPTIONS,
  sourceKindLabel,
  toSourceDraft,
  type SourceDraft,
} from "@/lib/source";

type SourceFieldsProps = { value: SourceDraft; onChange: (draft: SourceDraft) => void };

export function SourceFields({ value, onChange }: Readonly<SourceFieldsProps>) {
  const set = (changes: Partial<SourceDraft>) => onChange({ ...value, ...changes });
  return (
    <fieldset className="review-source-fields">
      <legend className="sr-only">Source</legend>
      <select
        className="review-select"
        aria-label="Source kind"
        value={value.kind}
        onChange={(e) => set({ kind: parseSourceKind(e.target.value) })}
      >
        <option value="">No Source</option>
        {SOURCE_KIND_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            Source: {option.label}
          </option>
        ))}
      </select>
      {value.kind !== "" && (
        <>
          <Input
            value={value.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="Source title"
            aria-label="Source title"
            maxLength={MAX_SOURCE_TITLE_LENGTH}
          />
          <Input
            type="url"
            value={value.url}
            onChange={(e) => set({ url: e.target.value })}
            placeholder={sourceNeedsUrl(value.kind) ? "Link" : "Link (optional)"}
            aria-label="Source link"
            maxLength={MAX_SOURCE_URL_LENGTH}
          />
          <Input
            value={value.location}
            onChange={(e) => set({ location: e.target.value })}
            placeholder={locationHint(value.kind)}
            aria-label="Source location"
            maxLength={MAX_SOURCE_LOCATION_LENGTH}
          />
        </>
      )}
    </fieldset>
  );
}

export function SourceView({ source }: Readonly<{ source: Source }>) {
  const label = `${sourceKindLabel(source.kind)}: ${source.title}`;
  return (
    <p className="review-source">
      <BookOpen size={14} aria-hidden />
      {source.url ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer">
          {label}
          <ExternalLink size={12} aria-label="opens in a new tab" />
        </a>
      ) : (
        <span>{label}</span>
      )}
      {source.location && <span className="review-source-location">{source.location}</span>}
    </p>
  );
}

type SourceEditorProps = { factId: Id<"facts">; source: Source | undefined; offline: boolean };

export function SourceEditor({ factId, source, offline }: Readonly<SourceEditorProps>) {
  const setSource = useMutation(api.facts.setSource);
  const [draft, setDraft] = useState<SourceDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (draft === null) {
    return (
      <div className="review-source-row">
        {source && <SourceView source={source} />}
        <Button
          variant="ghost"
          size="xs"
          icon={Pencil}
          disabled={offline}
          onClick={() => setDraft(toSourceDraft(source))}
        >
          {source ? "Edit Source" : "Add a Source"}
        </Button>
      </div>
    );
  }

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const next = fromSourceDraft(draft);
      await setSource(next === undefined ? { id: factId } : { id: factId, source: next });
      setDraft(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="review-source-edit">
      <SourceFields value={draft} onChange={setDraft} />
      {error && (
        <p className="review-error" role="alert">
          {error}
        </p>
      )}
      <div className="review-actions">
        <Button
          size="sm"
          icon={Check}
          loading={saving}
          disabled={!isSourceDraftComplete(draft)}
          onClick={() => void save()}
        >
          Save Source
        </Button>
        <Button variant="ghost" size="sm" icon={X} onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
