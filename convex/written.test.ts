// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { ErrorMessage, Role } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import { EMBEDDING_CONFIG } from "./library/embed";
import { MAX_WRITTEN_LENGTH, WrittenError } from "./library/written";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN = "admin-user";
const OTHER_ADMIN = "other-admin-user";
const MEMBER = "member-user";

const NOTE = [
  "Intro text.",
  "",
  "## Energy",
  "",
  "Mass and energy: $E = mc^2$.",
  "",
  '![Mass to energy](mentat-file:kg123 "excalidraw")',
].join("\n");

let embedded: string[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
  embedded = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { input: string[] };
      embedded.push(...body.input);
      return new Response(
        JSON.stringify({
          data: body.input.map((_text, index) => ({
            index,
            embedding: new Array<number>(EMBEDDING_CONFIG.dimensions).fill(0.1),
          })),
          usage: { prompt_tokens: 10 },
        })
      );
    })
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER_ADMIN, role: Role.Admin });
  });
  return {
    t,
    admin: t.withIdentity({ subject: ADMIN }),
    otherAdmin: t.withIdentity({ subject: OTHER_ADMIN }),
    member: t.withIdentity({ subject: MEMBER }),
  };
}

describe("written.create", () => {
  it("saves a pending written Document with its Markdown", async () => {
    const { t, admin } = await setup();

    const id = await admin.mutation(api.written.create, { title: " Physics ", body: NOTE });

    const document = await t.run((ctx) => ctx.db.get(id));
    expect(document).toMatchObject({
      userId: ADMIN,
      title: "Physics",
      body: NOTE,
      kind: DocumentKind.Written,
      status: DocumentStatus.Pending,
      url: `written:${id}`,
    });
  });

  it("refuses an empty title, an empty note, and a note past the limit", async () => {
    const { admin } = await setup();

    await expect(admin.mutation(api.written.create, { title: " ", body: "x" })).rejects.toThrow(
      WrittenError.EmptyTitle
    );
    await expect(admin.mutation(api.written.create, { title: "T", body: "  " })).rejects.toThrow(
      WrittenError.EmptyBody
    );
    await expect(
      admin.mutation(api.written.create, { title: "T", body: "x".repeat(MAX_WRITTEN_LENGTH + 1) })
    ).rejects.toThrow(WrittenError.TooLong);
  });

  it("refuses a member", async () => {
    const { member } = await setup();

    await expect(member.mutation(api.written.create, { title: "T", body: "x" })).rejects.toThrow(
      ErrorMessage.NotAuthorized
    );
  });
});

describe("written indexing", () => {
  it("stores the index text and makes Sections and Chunks from the Markdown", async () => {
    const { t, admin } = await setup();
    const documentId = await admin.mutation(api.written.create, { title: "Physics", body: NOTE });

    await t.action(internal.written.storeText, { documentId });
    const stored = await t.run(async (ctx) => {
      const document = await ctx.db.get(documentId);
      const blob = await ctx.storage.get(document!.textFileId!);
      return await blob!.text();
    });
    expect(stored).toBe(
      "Intro text.\n\n## Energy\n\nMass and energy: $E = mc^2$.\n\nDiagram: Mass to energy"
    );

    await t.action(internal.documentsIndex.index, { documentId });

    const { document, sections } = await t.run(async (ctx) => ({
      document: await ctx.db.get(documentId),
      sections: await ctx.db.query("sections").collect(),
    }));
    expect(document?.status).toBe(DocumentStatus.Ready);
    expect(sections.map((section) => section.heading)).toEqual(["", "Energy"]);
    expect(embedded).toEqual([
      "Physics\n\nIntro text.",
      "Physics\n\nEnergy\n\nMass and energy: $E = mc^2$.\n\nDiagram: Mass to energy",
    ]);
  });

  it("indexes the new text after an update", async () => {
    const { t, admin } = await setup();
    const documentId = await admin.mutation(api.written.create, { title: "Physics", body: NOTE });
    await t.action(internal.written.storeText, { documentId });
    await t.action(internal.documentsIndex.index, { documentId });

    await admin.mutation(api.written.update, { id: documentId, title: "Physics 2", body: "New text." });
    expect((await t.run((ctx) => ctx.db.get(documentId)))?.status).toBe(DocumentStatus.Pending);
    await t.action(internal.written.storeText, { documentId });
    await t.action(internal.documentsIndex.index, { documentId });

    const chunks = await t.run((ctx) => ctx.db.query("chunks").collect());
    expect(chunks.map((chunk) => chunk.text)).toEqual(["New text."]);
    expect(await admin.query(api.written.get, { id: documentId })).toMatchObject({
      title: "Physics 2",
      body: "New text.",
    });
  });

  it("refuses an update from another admin and an update of a link Document", async () => {
    const { t, admin, otherAdmin } = await setup();
    const documentId = await admin.mutation(api.written.create, { title: "Physics", body: NOTE });
    const linkId = await t.run((ctx) =>
      ctx.db.insert("documents", {
        userId: ADMIN,
        url: "https://example.com",
        cleanUrl: "https://example.com",
        kind: DocumentKind.WebPage,
        status: DocumentStatus.Ready,
      })
    );

    await expect(
      otherAdmin.mutation(api.written.update, { id: documentId, title: "T", body: "x" })
    ).rejects.toThrow(ErrorMessage.DocumentNotFound);
    expect(await otherAdmin.query(api.written.get, { id: documentId })).toBeNull();
    await expect(
      admin.mutation(api.written.update, { id: linkId, title: "T", body: "x" })
    ).rejects.toThrow(WrittenError.NotWritten);
  });
});
