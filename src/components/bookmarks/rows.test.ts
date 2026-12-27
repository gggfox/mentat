import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ArchiveRow, type Archived } from "./ArchiveList";
import { HistoryRow, type HistoryRowData } from "./HistoryList";

const ENTRY: HistoryRowData = {
  at: 0,
  action: "delete",
  actor: { kind: "oauthGrant", id: "g", clientName: "<b>Claude</b>" },
  bookmarkId: null,
  title: "<img src=x>",
  url: "https://example.com/a",
  folderBefore: ["Work"],
  folderAfter: null,
  count: 1,
  importCounts: null,
};

const ARCHIVED: Archived = {
  url: "https://example.com/a",
  title: "A page",
  folder: [],
  tags: [],
  createdAt: 0,
  archivedAt: 0,
  archivedBy: { kind: "accessToken", id: "t", name: "laptop" },
  removeAt: 0,
};

describe("the rows of the History and the Archive", () => {
  it("show who did the change, with plain text and a safe link", () => {
    const html = renderToStaticMarkup(createElement(HistoryRow, { entry: ENTRY }));
    expect(html).toContain("Connected client: &lt;b&gt;Claude&lt;/b&gt;");
    expect(html).toContain("bm-actor agent");
    expect(html).toContain("Deleted");
    expect(html).toContain("From Work");
    expect(html).toContain("&lt;img src=x&gt;");
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).not.toContain("<img");
  });

  it("marks a change of the owner as not an agent", () => {
    const html = renderToStaticMarkup(createElement(HistoryRow, { entry: { ...ENTRY, actor: { kind: "owner" } } }));
    expect(html).toContain(">You</span>");
    expect(html).not.toContain("bm-actor agent");
  });

  it("show who deleted a Bookmark in the Archive", () => {
    const html = renderToStaticMarkup(createElement(ArchiveRow, { row: ARCHIVED, onRestore: () => undefined }));
    expect(html).toContain("Access token: laptop");
    expect(html).toContain("Restore");
  });
});
