// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { Role } from "../convex/lib";
import schema from "../convex/schema";
import { importInBatches, parseBookmarkFile } from "../src/lib/bookmarkImport";
import chrome from "../src/lib/__fixtures__/bookmarks-chrome.html?raw";
import hostile from "../src/lib/__fixtures__/bookmarks-hostile.html?raw";

const modules = import.meta.glob("../convex/**/*.ts");

const ADMIN = "admin-user";

async function setup() {
  const t = convexTest(schema, modules);
  await t.run((ctx) => ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin }));
  return t.withIdentity({ subject: ADMIN });
}

async function importFile(user: Awaited<ReturnType<typeof setup>>, html: string) {
  const parsed = parseBookmarkFile(html);
  if (!parsed.ok) throw new Error(parsed.error);
  return await importInBatches(parsed.items, (args) => user.mutation(api.bookmarks.imports.importBatch, args));
}

describe("an import from the browser file to the server", () => {
  it("adds nothing on a second import and does not restore from the Archive", async () => {
    const user = await setup();
    expect((await importFile(user, chrome)).counts).toEqual({ added: 4, duplicate: 0, archived: 0, refused: 0 });
    const found = await user.query(api.bookmarks.queries.search, { text: "Docs", limit: 10 });
    expect(found.bookmarks.map((bookmark) => bookmark.folder)).toEqual([["Bookmarks bar", "Dev"]]);

    await user.mutation(api.bookmarks.mutations.remove, { ids: found.bookmarks.map((bookmark) => bookmark.id) });
    expect((await importFile(user, chrome)).counts).toEqual({ added: 0, duplicate: 3, archived: 1, refused: 0 });
  });

  it("saves no unsafe link and counts it as refused", async () => {
    const user = await setup();
    expect((await importFile(user, hostile)).counts).toEqual({ added: 1, duplicate: 0, archived: 0, refused: 4 });
    const page = await user.query(api.bookmarks.queries.list, { paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page.map((bookmark) => bookmark.url)).toEqual(["https://example.com/safe"]);
  });
});
