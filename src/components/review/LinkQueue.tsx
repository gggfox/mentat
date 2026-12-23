import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ExternalLink, Plus, RotateCcw, Trash2 } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { LINK_QUEUE_LIMITS, LinkStatus, type LinkStatusValue } from "../../../convex/review/linkQueue";
import { Button, Input, TextArea } from "@/components/ui";
import { errorMessage, siteName } from "@/components/library/format";

const STATUS_LABEL: Record<LinkStatusValue, string> = {
  queued: "Queued",
  inProgress: "In progress",
  done: "Done",
  failed: "Failed",
};

export function AddLinkForm() {
  const add = useMutation(api.linkQueue.add);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!url.trim() || saving) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const result = await add({ url, note });
      setMessage(result.duplicate ? "This link is already in the queue." : "Link added.");
      setUrl("");
      setNote("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="review-link-form" onSubmit={(event) => void handleSubmit(event)}>
      <Input
        type="url"
        inputMode="url"
        autoComplete="off"
        aria-label="Link"
        placeholder="https://"
        maxLength={LINK_QUEUE_LIMITS.urlLength}
        value={url}
        onChange={(event) => setUrl(event.target.value)}
      />
      <TextArea
        aria-label="Note"
        placeholder="Note, for example: only the sharding part"
        maxLength={LINK_QUEUE_LIMITS.noteLength}
        rows={2}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <Button type="submit" icon={Plus} variant="primary" disabled={!url.trim() || saving}>
        Add link
      </Button>
      {error && (
        <p className="review-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="review-archive-note" role="status">
          {message}
        </p>
      )}
    </form>
  );
}

type Item = NonNullable<ReturnType<typeof useQuery<typeof api.linkQueue.list>>>[number];

function LinkItem({ item, onError }: Readonly<{ item: Item; onError: (message: string) => void }>) {
  const retry = useMutation(api.linkQueue.retry);
  const remove = useMutation(api.linkQueue.remove);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const id: Id<"linkQueue"> = item.id;
  const hidden = item.factCount - item.facts.length;

  return (
    <li className="review-archive-row">
      <p className="review-archive-meta">
        <span className="review-link-status" data-status={item.status}>
          {STATUS_LABEL[item.status]}
        </span>
      </p>
      <a className="review-link-url" href={item.url} target="_blank" rel="noreferrer">
        {siteName(item.url)} <ExternalLink size={14} aria-hidden />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      {item.note && <p className="review-archive-reason">{item.note}</p>}
      {item.error && (
        <p className="review-error" role="alert">
          {item.error}
        </p>
      )}
      {item.factCount > 0 && (
        <ul className="review-link-facts" aria-label="Facts made">
          {item.facts.map((fact) => (
            <li key={fact.id}>{fact.front}</li>
          ))}
          {hidden > 0 && <li>and {hidden} more</li>}
        </ul>
      )}
      <div className="review-actions">
        {item.status === LinkStatus.Failed && (
          <Button
            size="sm"
            variant="secondary"
            icon={RotateCcw}
            disabled={busy}
            onClick={() => void run(() => retry({ id }))}
          >
            Retry
          </Button>
        )}
        {item.status !== LinkStatus.InProgress && (
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            disabled={busy}
            onClick={() => void run(() => remove({ id }))}
          >
            Remove
          </Button>
        )}
      </div>
    </li>
  );
}

export function LinkQueueList() {
  const items = useQuery(api.linkQueue.list);
  const [error, setError] = useState<string | null>(null);

  if (items === undefined) return <p className="review-archive-note">Loading the Link queue…</p>;
  if (items.length === 0) return <p className="review-archive-note">The Link queue is empty.</p>;
  return (
    <div className="review-archive">
      {error && (
        <p className="review-error" role="alert">
          {error}
        </p>
      )}
      <ul className="review-archive-list">
        {items.map((item) => (
          <LinkItem key={item.id} item={item} onError={setError} />
        ))}
      </ul>
    </div>
  );
}
