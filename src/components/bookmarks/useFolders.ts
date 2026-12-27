import { useEffect, useMemo, useState } from "react";
import { useQueries } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { nextFolderCursors, type FolderCount, type FolderPage } from "@/lib/bookmarks";

export type Folders = { rows: FolderCount[]; loaded: boolean };

export function useFolders(): Folders {
  const [cursors, setCursors] = useState<readonly string[]>([]);
  const requests = useMemo(
    () =>
      Object.fromEntries(
        ["", ...cursors].map((cursor, index) => {
          const args: Record<string, string> = cursor ? { cursor } : {};
          return [String(index), { query: api.bookmarks.queries.folders, args }];
        }),
      ),
    [cursors],
  );
  const results = useQueries(requests);
  const pages: (FolderPage | undefined)[] = ["", ...cursors].map((_, index) => {
    const result: FolderPage | Error | undefined = results[String(index)];
    if (result instanceof Error) throw result;
    return result;
  });
  const next = nextFolderCursors(pages);
  const nextKey = JSON.stringify(next);

  useEffect(() => {
    const wanted: string[] = JSON.parse(nextKey);
    setCursors((current) => (JSON.stringify(current) === nextKey ? current : wanted));
  }, [nextKey]);

  return {
    rows: pages.flatMap((page) => page?.folders ?? []),
    loaded: pages.every((page) => page !== undefined) && pages[pages.length - 1]?.isDone === true,
  };
}
