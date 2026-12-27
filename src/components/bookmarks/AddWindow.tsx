import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { AddResult } from "../../../convex/bookmarks/mutations";
import { EmptyState, Page } from "@/components/ui";
import { BookOpen } from "@/components/ui/icons";
import { Role, useRole } from "@/hooks/useRole";
import { authClient } from "@/lib/auth-client";
import { ADD_PATH, dropDraft, keepDraft, keptDraft, parseDraft, type BookmarkDraft } from "@/lib/bookmarkDraft";
import { addSummary } from "@/lib/bookmarks";
import { BookmarkForm, type BookmarkValues } from "./BookmarkForm";
import { ListSkeleton } from "./ListSkeleton";
import { useFolders } from "./useFolders";
import "./bookmarks.css";

function useDraft(): BookmarkDraft | null {
  const navigate = useNavigate();
  const [draft, setDraft] = useState<BookmarkDraft | null>(null);

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    if (fragment) {
      keepDraft(fragment);
      void navigate({ to: ADD_PATH, replace: true });
    }
    setDraft((current) => current ?? parseDraft(fragment || keptDraft()));
  }, [navigate]);

  return draft;
}

function Saved({ result }: Readonly<{ result: AddResult }>) {
  return (
    <div className="bm-import" role="status">
      <p className="bm-result">{addSummary(result)}</p>
      <p className="bm-note">
        {result.status !== "added" && "The old title, folder and Tags stay. "}
        You can close this window.
      </p>
    </div>
  );
}

function AddForm({ draft }: Readonly<{ draft: BookmarkDraft }>) {
  const add = useMutation(api.bookmarks.mutations.add);
  const folders = useFolders();
  const [result, setResult] = useState<AddResult | null>(null);

  const submit = async (values: BookmarkValues) => {
    const saved = await add(values);
    dropDraft();
    setResult(saved);
  };

  if (result) return <Saved result={result} />;
  return (
    <>
      <p className="bm-note">Nothing is saved before you click Save.</p>
      {draft.problem && (
        <p className="bm-error" role="alert">
          Mentat refused the link of the page. {draft.problem}.
        </p>
      )}
      <BookmarkForm
        folders={folders}
        initial={{ url: draft.url, title: draft.title, folder: [], tags: [] }}
        submitLabel="Save"
        onSubmit={submit}
      />
    </>
  );
}

export function AddWindow() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();
  const role = useRole();
  const draft = useDraft();
  const signedOut = !isPending && !session && draft !== null;

  useEffect(() => {
    if (signedOut) void navigate({ to: "/sign-in", search: { redirect: ADD_PATH }, replace: true });
  }, [signedOut, navigate]);

  const ready = session && draft && role !== undefined;
  return (
    <Page title="Add a Bookmark">
      {!ready && <ListSkeleton />}
      {ready && role === Role.Admin && <AddForm draft={draft} />}
      {ready && role !== Role.Admin && (
        <EmptyState icon={<BookOpen size={48} />} title="No access" framed role="alert">
          Only an admin can use Bookmarks.
        </EmptyState>
      )}
    </Page>
  );
}
