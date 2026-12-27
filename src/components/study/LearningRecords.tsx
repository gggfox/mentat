import { type FormEvent, useId, useState } from "react";
import { useMutation } from "convex/react";
import { Button, IconButton, SectionHeading, TextArea, useDialog } from "@/components/ui";
import { Pencil, Trash2 } from "@/components/ui/icons";
import { formatDate } from "@/components/library/format";
import { api } from "../../../convex/_generated/api";
import { STUDY_LIMITS } from "../../../convex/study/rules";
import { RECORD_LABEL, studyError, type StudyRecord } from "./studyView";

export function LearningRecords({ records }: Readonly<{ records: readonly StudyRecord[] }>) {
  const [editingId, setEditingId] = useState<StudyRecord["id"] | null>(null);
  return (
    <section className="study-records">
      <SectionHeading level={3}>Learning records</SectionHeading>
      {records.length === 0 ? (
        <p className="study-meta">Claude adds learning records at the end of a session.</p>
      ) : (
        <ul>
          {records.map((record) => (
            <li key={record.id}>
              {editingId === record.id ? (
                <RecordForm record={record} onClose={() => setEditingId(null)} />
              ) : (
                <RecordRow record={record} onEdit={() => setEditingId(record.id)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RecordRow({ record, onEdit }: Readonly<{ record: StudyRecord; onEdit: () => void }>) {
  const remove = useMutation(api.study.records.remove);
  const dialog = useDialog();

  const handleDelete = async () => {
    const ok = await dialog.confirm({
      title: "Delete this learning record?",
      message: record.text,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await remove({ id: record.id });
    } catch (e) {
      await dialog.notice({ title: "The delete failed", message: studyError(e) });
    }
  };

  return (
    <div className="study-record">
      <div className="study-record-text">
        <p className="study-meta">
          <span className={`study-kind ${record.kind}`}>{RECORD_LABEL[record.kind]}</span> {formatDate(record.savedAt)}
        </p>
        <p>{record.text}</p>
        {record.evidence && <p className="study-meta">Evidence: {record.evidence}</p>}
        {record.location && <p className="study-meta">{record.location}</p>}
      </div>
      <IconButton icon={Pencil} label={`Edit: ${record.text}`} onClick={onEdit} />
      <IconButton icon={Trash2} label={`Delete: ${record.text}`} tone="danger" onClick={handleDelete} />
    </div>
  );
}

function RecordForm({ record, onClose }: Readonly<{ record: StudyRecord; onClose: () => void }>) {
  const update = useMutation(api.study.records.update);
  const id = useId();
  const [text, setText] = useState(record.text);
  const [evidence, setEvidence] = useState(record.evidence ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await update({ id: record.id, text, evidence });
      onClose();
    } catch (e) {
      setError(studyError(e));
      setSaving(false);
    }
  };

  return (
    <form className="study-record-form" aria-label="Edit the learning record" onSubmit={handleSubmit}>
      <label htmlFor={`${id}-text`}>What it says about you</label>
      <TextArea
        id={`${id}-text`}
        name="text"
        rows={3}
        required
        autoFocus
        maxLength={STUDY_LIMITS.textLength}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <label htmlFor={`${id}-evidence`}>Evidence (optional)</label>
      <TextArea
        id={`${id}-evidence`}
        name="evidence"
        rows={2}
        maxLength={STUDY_LIMITS.textLength}
        value={evidence}
        onChange={(event) => setEvidence(event.target.value)}
      />
      {error && (
        <p className="study-error" role="alert">
          {error}
        </p>
      )}
      <div className="study-record-actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save
        </Button>
      </div>
    </form>
  );
}
