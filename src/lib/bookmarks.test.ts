import { ConvexError } from "convex/values";
import { describe, expect, it } from "vitest";
import {
  actorLabel,
  bookmarkError,
  folderChange,
  folderTree,
  looseCount,
  nextFolderCursors,
  tagsFromText,
} from "./bookmarks";

describe("the folder list", () => {
  const rows = [
    { folder: [], count: 2 },
    { folder: ["B"], count: 1 },
    { folder: ["A", "Child"], count: 3 },
    { folder: ["A", "Child"], count: 1 },
    { folder: ["A"], count: 1 },
  ];

  it("adds parents, joins the parts of two pages and counts the subfolders", () => {
    expect(folderTree(rows).map((node) => [node.name, node.depth, node.count])).toEqual([
      ["A", 1, 5],
      ["Child", 2, 4],
      ["B", 1, 1],
    ]);
    expect(looseCount(rows)).toBe(2);
  });

  it("reads the next page until the server says that it is done", () => {
    const page = (cursor: string, isDone: boolean) => ({ folders: [], isDone, continueCursor: cursor });
    expect(nextFolderCursors([undefined])).toEqual([]);
    expect(nextFolderCursors([page("one", false), undefined])).toEqual(["one"]);
    expect(nextFolderCursors([page("one", false), page("two", false)])).toEqual(["one", "two"]);
    expect(nextFolderCursors([page("one", false), page("two", true)])).toEqual(["one"]);
  });
});

describe("the words of the screen", () => {
  it("names each actor", () => {
    expect(actorLabel({ kind: "owner" })).toBe("You");
    expect(actorLabel({ kind: "accessToken", id: "1", name: "laptop" })).toBe("Access token: laptop");
    expect(actorLabel({ kind: "oauthGrant", id: "2", clientName: "Claude" })).toBe("Connected client: Claude");
  });

  it("says the folder before and after", () => {
    expect(folderChange(["A"], [])).toBe("From A to No folder");
    expect(folderChange(["A"], null)).toBe("From A");
    expect(folderChange(null, ["A", "B"])).toBe("In A / B");
    expect(folderChange(null, null)).toBeNull();
  });

  it("shows the message of the server and checks Tags before the call", () => {
    expect(bookmarkError(new ConvexError("You can have at most 10000 Bookmarks"))).toBe(
      "You can have at most 10000 Bookmarks",
    );
    expect(tagsFromText(" ai , web ,")).toEqual(["ai", "web"]);
    expect(tagsFromText("")).toEqual([]);
    expect(() => tagsFromText("a,b,c,d,e,f")).toThrow("Use at most 5 Tags");
  });
});
