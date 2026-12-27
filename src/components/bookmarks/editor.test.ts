import { createElement } from "react";
import { getFunctionName } from "convex/server";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../../../convex/_generated/dataModel";
import type { BookmarkValues } from "./BookmarkForm";

type FunctionRef = Parameters<typeof getFunctionName>[0];
type FormProps = { onSubmit: (values: BookmarkValues) => Promise<void> };

const seen = vi.hoisted((): { calls: [string, unknown][]; form: unknown } => ({ calls: [], form: null }));

vi.mock("convex/react", () => ({
  useMutation: (ref: FunctionRef) => async (args: unknown) => void seen.calls.push([getFunctionName(ref), args]),
}));
vi.mock("./BookmarkForm", () => ({
  BookmarkForm: (props: FormProps) => {
    seen.form = props;
    return null;
  },
}));

const { BookmarkEditor } = await import("./BookmarkRow");

function isForm(value: unknown): value is FormProps {
  return typeof value === "object" && value !== null && "onSubmit" in value;
}

function bookmarkId(value: string): value is Id<"bookmarks"> {
  return value.length > 0;
}

beforeEach(() => {
  seen.calls = [];
});

describe("the edit form of a Bookmark", () => {
  it("sends one mutation for one Save, also when the folder changes", async () => {
    const id = "bookmark-1";
    if (!bookmarkId(id)) throw new Error("no ID");
    const bookmark = { id, url: "https://example.com/a", title: "Old", folder: ["Work"], tags: [], createdAt: 0 };
    const onClose = vi.fn();
    renderToStaticMarkup(
      createElement(BookmarkEditor, { bookmark, folders: { rows: [] }, onRemove: () => undefined, onClose }),
    );
    if (!isForm(seen.form)) throw new Error("The editor shows no form");

    const values = { url: bookmark.url, title: "New", folder: ["Home"], tags: ["ai"] };
    await seen.form.onSubmit(values);
    expect(seen.calls).toEqual([["bookmarks/mutations:edit", { id, ...values }]]);
    expect(onClose).toHaveBeenCalledOnce();
  });
});
