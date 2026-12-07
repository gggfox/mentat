import { useState } from "react";
import { useMutation } from "convex/react";
import { Plus } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import { FactType } from "../../../convex/review/fact";
import { SegmentedControl } from "@/components/SegmentedControl";
import { Button, Input, TextArea } from "@/components/ui";
import { errorMessage } from "@/components/library/format";
import { parseTagInput } from "@/lib/review";

const TYPE_OPTIONS = [
  { value: FactType.Basic, label: "Basic" },
  { value: FactType.BasicReverse, label: "Basic and reverse" },
];

/** A plain-text form that makes a Fact. The rich editor replaces it later. */
export function AddFactForm({ onAdded }: Readonly<{ onAdded?: () => void }>) {
  const create = useMutation(api.facts.create);
  const [type, setType] = useState<FactType>(FactType.Basic);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canSave = front.trim() && back.trim() && parseTagInput(tags).length > 0;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      await create({
        type,
        front,
        back,
        tags: parseTagInput(tags),
      });
      setFront("");
      setBack("");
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
        placeholder="Front"
        aria-label="Front"
        rows={3}
      />
      <TextArea
        value={back}
        onChange={(e) => setBack(e.target.value)}
        placeholder="Back"
        aria-label="Back"
        rows={3}
      />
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
