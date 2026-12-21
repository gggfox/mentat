import { useState } from "react";
import { useMutation } from "convex/react";
import { Merge } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { TagSummary } from "../../../convex/tags";
import { Button, useDialog } from "@/components/ui";
import { errorMessage } from "./format";

export function TagMergePanel({ tags }: Readonly<{ tags: readonly TagSummary[] }>) {
  const merge = useMutation(api.tags.merge);
  const dialog = useDialog();
  const [from, setFrom] = useState<Id<"tags"> | "">("");
  const [into, setInto] = useState<Id<"tags"> | "">("");
  const [merging, setMerging] = useState(false);

  if (tags.length < 2) return null;
  const name = (id: Id<"tags"> | "") => tags.find((tag) => tag._id === id)?.name ?? "";

  const handleMerge = async () => {
    if (!from || !into) return;
    const ok = await dialog.confirm({
      title: `Merge "${name(from)}" into "${name(into)}"?`,
      message: `The Tag "${name(from)}" is deleted.`,
      confirmLabel: "Merge",
      danger: true,
    });
    if (!ok) return;
    setMerging(true);
    try {
      await merge({ from, into });
      setFrom("");
      setInto("");
    } catch (e) {
      await dialog.notice({ title: "The merge failed", message: errorMessage(e) });
    } finally {
      setMerging(false);
    }
  };

  return (
    <details className="ch library-usage library-tag-merge">
      <summary>
        <span>Tags</span>
        <span className="library-usage-total">{tags.length}</span>
      </summary>
      <div className="library-tag-merge-body">
        <label>
          Merge
          <TagSelect tags={tags} value={from} onChange={setFrom} />
        </label>
        <label>
          into
          <TagSelect tags={tags} value={into} onChange={setInto} />
        </label>
        <Button
          size="sm"
          icon={Merge}
          loading={merging}
          disabled={!from || !into || from === into}
          onClick={handleMerge}
        >
          Merge Tags
        </Button>
      </div>
    </details>
  );
}

function TagSelect({
  tags,
  value,
  onChange,
}: Readonly<{
  tags: readonly TagSummary[];
  value: Id<"tags"> | "";
  onChange: (id: Id<"tags"> | "") => void;
}>) {
  return (
    <select
      className="library-tag-select"
      value={value}
      onChange={(event) => onChange(event.target.value as Id<"tags"> | "")}
    >
      <option value="">Select a Tag</option>
      {tags.map((tag) => (
        <option key={tag._id} value={tag._id}>
          {tag.name}
        </option>
      ))}
    </select>
  );
}
