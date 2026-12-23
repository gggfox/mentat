import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Archive, ArrowDownUp, Flame, Layers, Link2, PartyPopper, Plus, Tag } from "@/components/ui/icons";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { ArchiveView } from "@/components/review/ArchiveView";
import { archiveBadge } from "@/lib/archive";
import { AddFactForm } from "@/components/review/AddFactForm";
import { CardView } from "@/components/review/CardView";
import { FactExport } from "@/components/review/FactExport";
import { FactImport } from "@/components/review/FactImport";
import { AddLinkForm, LinkQueueList } from "@/components/review/LinkQueue";
import { OfflineNotice } from "@/components/review/OfflineNotice";
import { ReviewProgress } from "@/components/review/ReviewProgress";
import { useReviewSession } from "@/components/review/useReviewSession";
import { EmptyState, ExpandButton, Expander, Page, Panel, Skeleton, SkeletonGroup, UndoRow } from "@/components/ui";
import "@/components/review/review.css";

export const Route = createFileRoute("/_tabs/review")({
  component: ReviewScreen,
});

const ADD_FACT_ID = "add-fact";
const FACT_FILES_ID = "fact-files";
const TAGS_ID = "review-tags";
const ARCHIVE_ID = "fact-archive";
const LINK_QUEUE_ID = "link-queue";

function dayCount(count: number): string {
  return `${count} ${count === 1 ? "day" : "days"}`;
}

type EmptyProps = { tag: string | null; done: number; streak: number };

function EmptyQueue({ tag, done, streak }: Readonly<EmptyProps>) {
  if (tag) {
    return (
      <EmptyState icon={<PartyPopper size={72} />} title="Done for today">
        No Cards are due with this Tag.
      </EmptyState>
    );
  }
  if (done > 0) {
    return (
      <EmptyState icon={<PartyPopper size={72} />} title="Done for today">
        Streak: {dayCount(streak)}.
      </EmptyState>
    );
  }
  return (
    <EmptyState icon={<Layers size={72} />} title="No Cards to review">
      No Card is due now. Use Add a Fact below: each Fact makes its Cards. You can also import a Facts file. An admin
      can propose Facts from a Document in the Library.
    </EmptyState>
  );
}

type TagPickerProps = {
  tags: readonly string[];
  value: string | null;
  open: boolean;
  onPick: (tag: string | null) => void;
};

function TagPicker({ tags, value, open, onPick }: Readonly<TagPickerProps>) {
  const options = [
    { key: "", label: "All Tags", tag: null },
    ...tags.map((name) => ({ key: name, label: name, tag: name })),
  ];
  return (
    <Expander id={TAGS_ID} open={open} label="Filter by Tag">
      <fieldset className="review-tag-picks">
        <legend className="sr-only">Filter by Tag</legend>
        {options.map((option) => (
          <label key={option.key} className="review-tag-pick">
            <input
              className="sr-only"
              type="radio"
              name="review-tag"
              checked={option.tag === value}
              onChange={() => onPick(option.tag)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>
    </Expander>
  );
}

type Section = "tags" | "add" | "files" | "archive" | "links";

function useSections() {
  const [open, setOpen] = useState<ReadonlySet<Section>>(new Set());
  const toggle = (section: Section) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  const close = (section: Section) =>
    setOpen((current) => {
      const next = new Set(current);
      next.delete(section);
      return next;
    });
  return { isOpen: (section: Section) => open.has(section), toggle, close };
}

function ReviewScreen() {
  const session = useReviewSession();
  const { cards, done, tag, streak } = session;
  const current = cards[0];
  const sections = useSections();
  const archived = useQuery(api.factArchive.count);

  return (
    <Page title="Review" className="review-page" meta={session.loaded ? `${cards.length} left` : undefined}>
      <OfflineNotice online={session.online} pendingCount={session.pendingCount} />
      {session.loaded && <ReviewProgress done={done} left={cards.length} />}
      <div className="review-toolbar">
        <span className="review-streak" title="Days in a row with a Review">
          <Flame size={18} aria-hidden />
          {dayCount(streak)}
        </span>
        <ExpandButton
          controls={TAGS_ID}
          open={sections.isOpen("tags")}
          onToggle={() => sections.toggle("tags")}
          icon={Tag}
          size="sm"
        >
          <span className="review-tag-current">{tag ?? "All Tags"}</span>
        </ExpandButton>
      </div>
      <TagPicker
        tags={session.tags}
        value={tag}
        open={sections.isOpen("tags")}
        onPick={(picked) => {
          session.setTag(picked);
          sections.close("tags");
        }}
      />

      {session.error && (
        <p className="review-error" role="alert">
          {session.error}
        </p>
      )}

      {session.pending.map((entry) => (
        <UndoRow key={entry.key} label={entry.label} onUndo={() => session.undo(entry.key)} />
      ))}

      {current && (
        <CardView
          key={current.cardId}
          card={current}
          position={done + 1}
          total={done + cards.length}
          busy={session.busy}
          offline={!session.online}
          onGrade={session.handleGrade}
          onPause={() => session.pause(current.cardId)}
          onReset={() => session.reset(current.cardId)}
          onDeleteFact={() => session.deleteFact(current.factId)}
        />
      )}
      {!current && !session.loaded && <CardSkeleton />}
      {!current && session.loaded && <EmptyQueue tag={tag} done={done} streak={streak} />}

      <div className="review-tools">
        <ExpandButton
          controls={ADD_FACT_ID}
          open={sections.isOpen("add")}
          onToggle={() => sections.toggle("add")}
          icon={Plus}
          variant="primary"
          fullWidth
        >
          Add a Fact
        </ExpandButton>
        <ExpandButton
          controls={LINK_QUEUE_ID}
          open={sections.isOpen("links")}
          onToggle={() => sections.toggle("links")}
          icon={Link2}
          fullWidth
        >
          Add link
        </ExpandButton>
        <ExpandButton
          controls={FACT_FILES_ID}
          open={sections.isOpen("files")}
          onToggle={() => sections.toggle("files")}
          icon={ArrowDownUp}
          fullWidth
        >
          Import or export
        </ExpandButton>
        <ExpandButton
          controls={ARCHIVE_ID}
          open={sections.isOpen("archive")}
          onToggle={() => sections.toggle("archive")}
          icon={Archive}
          fullWidth
        >
          Archive
          {archived && archived.count > 0 && (
            <span className="review-archive-badge">
              {archiveBadge(archived.count, archived.more)}
              <span className="sr-only"> archived Facts</span>
            </span>
          )}
        </ExpandButton>
      </div>
      <Expander id={ADD_FACT_ID} open={sections.isOpen("add")} label="Add a Fact">
        <Panel className="review-form">
          <AddFactForm />
        </Panel>
      </Expander>
      <Expander id={LINK_QUEUE_ID} open={sections.isOpen("links")} label="Link queue">
        <Panel className="review-form">
          <AddLinkForm />
          <LinkQueueList />
        </Panel>
      </Expander>
      <Expander id={FACT_FILES_ID} open={sections.isOpen("files")} label="Import or export Facts">
        <Panel className="review-files">
          <FactImport />
          <FactExport tags={session.tags} />
        </Panel>
      </Expander>
      <Expander id={ARCHIVE_ID} open={sections.isOpen("archive")} label="Archived Facts">
        <Panel className="review-archive-panel">{sections.isOpen("archive") && <ArchiveView />}</Panel>
      </Expander>
    </Page>
  );
}

function CardSkeleton() {
  return (
    <Panel className="review-card">
      <SkeletonGroup label="Loading the Cards" className="review-card-skeleton">
        <Skeleton width="30%" />
        <Skeleton width="85%" height="1.6em" />
        <Skeleton width="60%" height="1.6em" />
        <Skeleton height={52} />
      </SkeletonGroup>
    </Panel>
  );
}
