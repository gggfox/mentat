import { useState } from "react";
import { useMutation } from "convex/react";
import { Plus } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { FactType } from "../../../convex/review/fact";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Button, Input, TextArea } from "@/components/ui";
import { errorMessage } from "@/components/library/format";
import { parseChoiceLines, parseTagInput } from "@/lib/review";

const TYPE_OPTIONS = [
  { value: FactType.Basic, label: "Basic" },
  { value: FactType.BasicReverse, label: "Basic and reverse" },
  { value: FactType.MultipleChoice, label: "Multiple choice" },
];

/** A plain-text form that makes a Fact. The rich editor replaces it later. */
export function AddFactForm({ onAdded }: Readonly<{ onAdded?: () => void }>) {
  const create = useMutation(api.facts.create);
  const [type, setType] = useState<FactType>(FactType.Basic);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [choicesText, setChoicesText] = useState("");
  const [answer, setAnswer] = useState("1");
  const [explanation, setExplanation] = useState("");
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const multipleChoice = type === FactType.MultipleChoice;
  const choices = parseChoiceLines(choicesText);
  const answerIndex = Math.min(Number(answer), choices.length) - 1;
  const hasBody = multipleChoice ? choices.length >= 2 : back.trim();
  const canSave = front.trim() && hasBody && parseTagInput(tags).length > 0;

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
      onAdded?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="review-form" onSubmit={handleSubmit}>
      <SegmentedControl options={TYPE_OPTIONS} value={type} onChange={setType} />
      <TextArea
        value={front}
        onChange={(e) => setFront(e.target.value)}
        placeholder={multipleChoice ? "Question" : "Front"}
        aria-label={multipleChoice ? "Question" : "Front"}
        rows={3}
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
            className="review-tag-select"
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
          <TextArea
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Explanation (optional)"
            aria-label="Explanation"
            rows={2}
          />
        </>
      ) : (
        <TextArea
          value={back}
          onChange={(e) => setBack(e.target.value)}
          placeholder="Back"
          aria-label="Back"
          rows={3}
        />
      )}
      <Input
        value={tags}
        onChange={(e) => setTags(e.target.value)}
        placeholder="Tags, separated by commas"
        aria-label="Tags"
      />
      {error && <p className="review-error">{error}</p>}
      <Button type="submit" icon={Plus} disabled={!canSave} loading={saving}>
        Add Fact
      </Button>
    </form>
  );
}
