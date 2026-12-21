import { useId, useState } from "react";
import { useMutation } from "convex/react";
import { ArrowDown, ArrowUp, Plus, X } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { MAX_TAGS, MAX_TAG_LENGTH, tagKey } from "../../../convex/library/tag";
import { Button, IconButton, Input, InputGroup, useDialog } from "@/components/ui";
import { errorMessage } from "./format";

type TagEditorProps = {
  documentId: Id<"documents">;
  tags: readonly string[];
  allTags: readonly string[];
  onClose: () => void;
};

export function TagEditor({ documentId, tags, allTags, onClose }: Readonly<TagEditorProps>) {
  const setTags = useMutation(api.documents.setTags);
  const dialog = useDialog();
  const [draft, setDraft] = useState<string[]>([...tags]);
  const [newTag, setNewTag] = useState("");
  const [saving, setSaving] = useState(false);
  const listId = useId();

  const move = (index: number, offset: number) => {
    const next = [...draft];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    setDraft(next);
  };

  const add = () => {
    const name = newTag.trim();
    if (!name || draft.some((tag) => tagKey(tag) === tagKey(name))) return;
    setDraft([...draft, name]);
    setNewTag("");
  };

  const save = async () => {
    setSaving(true);
    try {
      await setTags({ id: documentId, tags: draft });
      onClose();
    } catch (e) {
      await dialog.notice({ title: "The Tags were not saved", message: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="library-tag-editor">
      <ol>
        {draft.map((tag, index) => (
          <li key={tag}>
            <span>{tag}</span>
            <IconButton
              icon={ArrowUp}
              label={`Move ${tag} up`}
              size={14}
              disabled={index === 0}
              onClick={() => move(index, -1)}
            />
            <IconButton
              icon={ArrowDown}
              label={`Move ${tag} down`}
              size={14}
              disabled={index === draft.length - 1}
              onClick={() => move(index, 1)}
            />
            <IconButton
              icon={X}
              label={`Remove ${tag}`}
              size={14}
              tone="danger"
              disabled={draft.length === 1}
              onClick={() => setDraft(draft.filter((_, i) => i !== index))}
            />
          </li>
        ))}
      </ol>
      {draft.length < MAX_TAGS && (
        <form
          className="library-tag-editor-add"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <InputGroup>
            <Input
              value={newTag}
              onChange={(event) => setNewTag(event.target.value)}
              placeholder="Add a Tag"
              aria-label="New Tag"
              maxLength={MAX_TAG_LENGTH}
              list={listId}
            />
            <IconButton icon={Plus} label="Add the Tag" type="submit" tone="accent" />
          </InputGroup>
          <datalist id={listId}>
            {allTags.map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
        </form>
      )}
      <div className="library-tag-editor-actions">
        <Button variant="secondary" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" loading={saving} disabled={draft.length === 0} onClick={save}>
          Save Tags
        </Button>
      </div>
    </div>
  );
}
