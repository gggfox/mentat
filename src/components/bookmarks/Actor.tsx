import type { BookmarkActor } from "../../../convex/bookmarks/rules";
import { cx } from "@/components/ui/cx";
import { actorLabel, isAgent } from "@/lib/bookmarks";

export function Actor({ actor }: Readonly<{ actor: BookmarkActor }>) {
  return <span className={cx("bm-actor", isAgent(actor) && "agent")}>{actorLabel(actor)}</span>;
}

export function ActorNote() {
  return (
    <p className="bm-note">
      A filled label is an agent. The name is the name of its Access token or the name that its client reports. Mentat
      does not verify a client name.
    </p>
  );
}
