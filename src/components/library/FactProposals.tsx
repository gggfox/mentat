import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { AlertTriangle, Check, Flag, Loader2, Pencil, Plus, X } from "@/components/ui/icons";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { RunStatus } from "../../../convex/review/proposalRules";
import { Button, Input, TextArea, useDialog } from "@/components/ui";
import { MarkdownView } from "@/components/editor/MarkdownView";
import { errorMessage } from "./format";

type View = FunctionReturnType<typeof api.factProposals.forDocument>;
type Proposal = View["proposals"][number];

export function FactProposals({ documentId }: Readonly<{ documentId: Id<"documents"> }>) {
  const view = useQuery(api.factProposals.forDocument, { documentId });
  const make = useMutation(api.factProposals.make);
  const dialog = useDialog();
  const [starting, setStarting] = useState(false);

  if (!view) {
    return (
      <div className="proposals">
        <Loader2 size={14} className="spin" aria-hidden /> Loading the Fact proposals
      </div>
    );
  }

  const running = view.run?.active ?? false;
  const handleMake = async () => {
    setStarting(true);
    try {
      await make({ documentId });
    } catch (e) {
      await dialog.notice({ title: "No Fact proposals were made", message: errorMessage(e) });
    } finally {
      setStarting(false);
    }
  };

  return (
    <section className="proposals" aria-label="Fact proposals">
      {view.proposals.map((proposal) => (
        <ProposalCard key={proposal._id} proposal={proposal} />
      ))}

      {running && (
        <p className="proposals-status">
          <Loader2 size={14} className="spin" aria-hidden /> The LLM is making Facts
        </p>
      )}
      {!running && view.run?.status === RunStatus.Failed && (
        <p className="proposals-status error">The last run failed: {view.run.error}</p>
      )}
      {!running && view.run?.status === RunStatus.Done && view.proposals.length === 0 && (
        <p className="proposals-status">No open Fact proposals.</p>
      )}

      <div className="proposals-footer">
        <Button
          size="sm"
          variant="outline"
          icon={Plus}
          loading={starting}
          disabled={running || !view.budget.canRun}
          onClick={handleMake}
        >
          {view.run ? "Ask for more" : "Make Facts"}
        </Button>
        <BudgetNote budget={view.budget} />
      </div>
    </section>
  );
}

function BudgetNote({ budget }: Readonly<{ budget: View["budget"] }>) {
  const spent = `$${budget.spentUsd.toFixed(2)} of $${budget.limitUsd.toFixed(2)} today`;
  if (budget.canRun) return <span className="proposals-budget">{spent}</span>;
  const resets = new Date(budget.resetsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <span className="proposals-budget used-up" role="status">
      The daily limit for review LLM work is used up ({spent}). It starts again at {resets}.
    </span>
  );
}

function ProposalCard({ proposal }: Readonly<{ proposal: Proposal }>) {
  const accept = useMutation(api.factProposals.accept);
  const reject = useMutation(api.factProposals.reject);
  const flag = useMutation(api.factProposals.flag);
  const dialog = useDialog();
  const [editing, setEditing] = useState(false);
  const [flagging, setFlagging] = useState(false);
  const [front, setFront] = useState(proposal.front);
  const [back, setBack] = useState(proposal.back);
  const [tags, setTags] = useState(proposal.tags.join(", "));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      await dialog.notice({ title: "The action failed", message: errorMessage(e) });
      setBusy(false);
    }
  };

  const tagList = tags
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);

  return (
    <article className="proposal">
      {editing ? (
        <div className="proposal-edit">
          <TextArea aria-label="Front" value={front} rows={2} onChange={(e) => setFront(e.target.value)} />
          <TextArea aria-label="Back" value={back} rows={3} onChange={(e) => setBack(e.target.value)} />
          <Input aria-label="Tags, separated by commas" value={tags} onChange={(e) => setTags(e.target.value)} />
        </div>
      ) : (
        <>
          <div className="proposal-front">
            <MarkdownView source={front} />
          </div>
          <div className="proposal-back">
            <MarkdownView source={back} />
          </div>
        </>
      )}

      {proposal.quote && (
        <blockquote className="proposal-quote">
          {proposal.quote}
          {!proposal.quoteFound && (
            <span className="proposal-quote-warning">
              <AlertTriangle size={12} aria-hidden /> This Quote is not in the Document text.
            </span>
          )}
        </blockquote>
      )}

      {!editing && tagList.length > 0 && (
        <div className="library-row-tags">
          {tagList.map((tag) => (
            <span key={tag} className="library-tag">
              {tag}
            </span>
          ))}
        </div>
      )}

      {flagging ? (
        <div className="proposal-flag">
          <Input
            aria-label="Why is this proposal wrong?"
            placeholder="Why is it wrong? For example: not in the Document"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button
            size="sm"
            variant="danger"
            loading={busy}
            onClick={() => run(() => flag({ id: proposal._id, reason }))}
          >
            Flag
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setFlagging(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="proposal-actions">
          <Button
            size="sm"
            icon={Check}
            loading={busy}
            onClick={() => run(() => accept({ id: proposal._id, front, back, tags: tagList }))}
          >
            Accept
          </Button>
          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(!editing)}>
            {editing ? "Preview" : "Edit"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={X}
            disabled={busy}
            onClick={() => run(() => reject({ id: proposal._id }))}
          >
            Reject
          </Button>
          <Button size="sm" variant="ghost" icon={Flag} disabled={busy} onClick={() => setFlagging(true)}>
            Flag
          </Button>
        </div>
      )}
    </article>
  );
}
