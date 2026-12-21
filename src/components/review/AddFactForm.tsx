import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { FactType, MAX_FIELD_LENGTH } from "../../../convex/review/fact";
import { RichEditor } from "@/components/editor/RichEditor";
import { Button, Input, TextArea } from "@/components/ui";
import { Role, useRole } from "@/hooks/useRole";
import { errorMessage } from "@/components/library/format";
import { parseChoiceLines, parseTagInput } from "@/lib/review";
import { EMPTY_SOURCE_DRAFT, fromSourceDraft, isSourceDraftComplete, type SourceDraft } from "@/lib/source";
import { SourceFields } from "./FactSource";

const TYPE_OPTIONS = [
  { value: FactType.Basic, label: "Basic" },
  { value: FactType.BasicReverse, label: "Basic and reverse" },
  { value: FactType.MultipleChoice, label: "Multiple choice" },
  { value: FactType.Cloze, label: "Cloze" },
];

type FactTypePickerProps = { value: FactType; onChange: (type: FactType) => void };

function FactTypePicker({ value, onChange }: Readonly<FactTypePickerProps>) {
  return (
    <div className="review-types" role="radiogroup" aria-label="Fact type">
      {TYPE_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className="review-type"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The form that makes a Fact. Front, Back and Explanation use the rich editor. */
export function AddFactForm({ onAdded }: Readonly<{ onAdded?: () => void }>) {
  const create = useMutation(api.facts.create);
  const isAdmin = useRole() === Role.Admin;
  const documents = useQuery(api.documents.list, isAdmin ? {} : "skip");
  const [documentId, setDocumentId] = useState<Id<"documents"> | "">("");
  const [type, setType] = useState<FactType>(FactType.Basic);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [choicesText, setChoicesText] = useState("");
  const [answer, setAnswer] = useState("1");
  const [explanation, setExplanation] = useState("");
  const [tags, setTags] = useState("");
  const [source, setSource] = useState<SourceDraft>(EMPTY_SOURCE_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const multipleChoice = type === FactType.MultipleChoice;
  const cloze = type === FactType.Cloze;
  const frontLabel = multipleChoice ? "Question" : cloze ? "Text with hidden parts, like {{c1::answer}}" : "Front";
  const choices = parseChoiceLines(choicesText);
  const answerIndex = Math.min(Number(answer), choices.length) - 1;
  const hasBody = multipleChoice ? choices.length >= 2 : cloze || back.trim();
  const fieldsFit = [front, back, explanation].every((field) => field.length <= MAX_FIELD_LENGTH);
  const canSave =
    front.trim() && hasBody && fieldsFit && parseTagInput(tags).length > 0 && isSourceDraftComplete(source);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      await create({
        type,
        front,
        tags: parseTagInput(tags),
        documentId: documentId || undefined,
        source: fromSourceDraft(source),
        ...(multipleChoice
          ? {
              choices,
              answerIndex: answerIndex,
              explanation: explanation.trim() || undefined,
            }
          : { back }),
      });
      setFront("");
      setBack("");
      setChoicesText("");
      setAnswer("1");
      setExplanation("");
      setSource(EMPTY_SOURCE_DRAFT);
      onAdded?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="review-form-body" onSubmit={handleSubmit}>
      <FactTypePicker value={type} onChange={setType} />
      <RichEditor
        value={front}
        onChange={setFront}
        label={frontLabel}
        placeholder={frontLabel}
        maxLength={MAX_FIELD_LENGTH}
      />
      {multipleChoice ? (
        <>
          <TextArea
            value={choicesText}
            onChange={(e) => setChoicesText(e.target.value)}
            placeholder="Choices, one on each line (2 to 6)"
            aria-label="Choices"
            rows={4}
          />
          <select
            className="review-select"
            aria-label="Answer"
            value={String(answerIndex + 1)}
            onChange={(e) => setAnswer(e.target.value)}
          >
            {choices.map((choice, index) => (
              <option key={index} value={String(index + 1)}>
                Answer: {index + 1}. {choice}
              </option>
            ))}
          </select>
          <RichEditor
            value={explanation}
            onChange={setExplanation}
            label="Explanation"
            placeholder="Explanation (optional)"
            maxLength={MAX_FIELD_LENGTH}
          />
        </>
      ) : (
        <RichEditor
          value={back}
          onChange={setBack}
          label={cloze ? "Extra" : "Back"}
          placeholder={cloze ? "Extra (optional)" : "Back"}
          maxLength={MAX_FIELD_LENGTH}
        />
      )}
      {documents && documents.length > 0 && (
        <select
          className="review-select"
          aria-label="Source Document"
          value={documentId}
          onChange={(e) => setDocumentId(e.target.value as Id<"documents"> | "")}
        >
          <option value="">No source Document</option>
          {documents.map((document) => (
            <option key={document._id} value={document._id}>
              {document.title ?? document.url}
            </option>
          ))}
        </select>
      )}
      <SourceFields value={source} onChange={setSource} />
      <Input
        value={tags}
        onChange={(e) => setTags(e.target.value)}
        placeholder="Tags, separated by commas"
        aria-label="Tags"
      />
      {error && (
        <p className="review-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" icon={Plus} disabled={!canSave} loading={saving}>
        Add Fact
      </Button>
    </form>
  );
}
