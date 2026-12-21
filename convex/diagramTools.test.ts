// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api } from "./_generated/api";
import { ErrorMessage, Role } from "./lib";
import { DiagramError } from "./library/diagramScene";
import { EDITOR_FILE_LIMITS } from "./library/editorFile";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const USER = "admin-user";
const OTHER_USER = "other-admin-user";

beforeEach(() => {
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const responseSchema = z.object({
  result: z.object({ isError: z.boolean().optional(), content: z.array(z.object({ text: z.string() })).min(1) }),
});
const listedSchema = z.object({
  format: z.literal("excalidraw"),
  diagrams: z.array(z.object({ storageId: z.string(), alt: z.string(), field: z.string() })),
});
const gotSchema = z.object({
  format: z.literal("excalidraw"),
  storageId: z.string(),
  alt: z.string().nullable(),
  scene: z.object({ elements: z.array(z.looseObject({ id: z.string() })) }),
});
const madeSchema = z.object({ storageId: z.string(), field: z.string(), link: z.string() });

const BOX = { id: "box", type: "rectangle", x: 0, y: 0, width: 100, height: 60 };
const TEXT = { id: "label", type: "text", x: 10, y: 10, text: "Start", fontSize: 20 };
const SCENE = { elements: [BOX, TEXT] };

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("userRoles", { userId: USER, role: Role.Admin });
    await ctx.db.insert("userRoles", { userId: OTHER_USER, role: Role.Admin });
  });
  const tokenOf = async (userId: string) =>
    (await t.withIdentity({ subject: userId }).action(api.accessTokens.create, { name: "Test" })).token;
  const tokens: Record<string, string> = { [USER]: await tokenOf(USER), [OTHER_USER]: await tokenOf(OTHER_USER) };
  const raw = async (name: string, args: Record<string, unknown>, userId = USER) => {
    const response = await t.fetch("/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${tokens[userId] ?? ""}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
    const { result } = responseSchema.parse(await response.json());
    return { isError: result.isError ?? false, text: result.content[0]?.text ?? "" };
  };
  const call = async <T>(shape: z.ZodType<T>, name: string, args: Record<string, unknown>, userId = USER) => {
    const result = await raw(name, args, userId);
    expect(result.isError, result.text).toBe(false);
    return shape.parse(JSON.parse(result.text));
  };
  const fail = async (name: string, args: Record<string, unknown>, userId = USER) => {
    const result = await raw(name, args, userId);
    expect(result.isError, result.text).toBe(true);
    return result.text;
  };
  const fact = (userId = USER, fields: Record<string, unknown> = {}) =>
    t.run((ctx) => ctx.db.insert("facts", { userId, type: "basic", front: "Q", back: "A", ...fields }));
  const written = (userId = USER, body = "Intro") =>
    t.run((ctx) =>
      ctx.db.insert("documents", {
        userId,
        url: "written:x",
        cleanUrl: "written:x",
        title: "Note",
        body,
        kind: "written",
        status: "ready",
      }),
    );
  return { t, call, fail, fact, written };
}

describe("diagram tools on a Fact", () => {
  it("creates, lists, reads and updates a diagram", async () => {
    const { t, call, fact } = await setup();
    const factId = await fact();

    expect((await call(listedSchema, "list_diagrams", { factId })).diagrams).toEqual([]);

    const made = await call(madeSchema, "create_diagram", { factId, alt: "Flow", scene: SCENE });
    expect(made.field).toBe("back");
    expect(made.link).toBe(`![Flow](mentat-file:${made.storageId} "excalidraw")`);
    const stored = await t.run((ctx) => ctx.db.get(factId));
    expect(stored?.back).toBe(`A\n\n${made.link}\n`);
    const rows = await t.run((ctx) => ctx.db.query("editorFiles").collect());
    expect(rows).toMatchObject([{ userId: USER, storageId: made.storageId }]);

    const listed = await call(listedSchema, "list_diagrams", { factId });
    expect(listed.diagrams).toEqual([{ storageId: made.storageId, alt: "Flow", field: "back" }]);

    const got = await call(gotSchema, "get_diagram", { storageId: made.storageId, factId });
    expect(got.alt).toBe("Flow");
    expect(got.scene.elements).toEqual([BOX, TEXT]);
    expect((await call(gotSchema, "get_diagram", { storageId: made.storageId })).alt).toBeNull();

    const next = { elements: [BOX, TEXT, { id: "end", type: "ellipse", x: 200, y: 0, width: 50, height: 50 }] };
    const updated = await call(madeSchema, "update_diagram", { factId, storageId: made.storageId, scene: next });
    expect(updated.storageId).not.toBe(made.storageId);
    const after = await call(listedSchema, "list_diagrams", { factId });
    expect(after.diagrams).toEqual([{ storageId: updated.storageId, alt: "Flow", field: "back" }]);
    const reread = await call(gotSchema, "get_diagram", { storageId: updated.storageId, factId });
    expect(reread.scene.elements).toHaveLength(3);
    const fileCount = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
    expect(fileCount).toBe(2);
  });

  it("uses the explanation of a Multiple choice Fact, and the field that the caller gives", async () => {
    const { t, call, fact } = await setup();
    const choice = await fact(USER, { type: "multipleChoice", back: "", choices: ["a", "b"], answerIndex: 0 });
    const made = await call(madeSchema, "create_diagram", { factId: choice, alt: "Why", scene: SCENE });
    expect(made.field).toBe("explanation");
    const front = await call(madeSchema, "create_diagram", { factId: choice, field: "front", alt: "Q", scene: SCENE });
    expect(front.field).toBe("front");
    const stored = await t.run((ctx) => ctx.db.get(choice));
    expect(stored?.explanation).toContain(made.storageId);
    expect(stored?.front).toContain(front.storageId);
  });

  it("reads a diagram that the app made, with an app payload", async () => {
    const { t, call, fact } = await setup();
    const factId = await fact();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"><metadata><!-- payload-type:application/vnd.excalidraw+json --><!-- payload-version:2 --><!-- payload-start -->${btoa(
      JSON.stringify({
        version: "1",
        encoding: "bstring",
        compressed: false,
        encoded: JSON.stringify({ type: "excalidraw", elements: [BOX] }),
      }),
    )}<!-- payload-end --></metadata></svg>`;
    const storageId = await t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob([svg], { type: "image/svg+xml" }));
      await ctx.db.insert("editorFiles", { userId: USER, storageId: id, size: svg.length });
      await ctx.db.patch(factId, { back: `![Old](mentat-file:${id} "excalidraw")` });
      return id;
    });
    const got = await call(gotSchema, "get_diagram", { storageId, factId });
    expect(got).toMatchObject({ alt: "Old", scene: { elements: [BOX] } });
  });
});

describe("diagram tools on a written Document", () => {
  it("creates, lists and updates a diagram in the body, and indexes the Document again", async () => {
    const { t, call, written } = await setup();
    const documentId = await written();
    const made = await call(madeSchema, "create_diagram", { documentId, alt: "Map", scene: SCENE });
    expect(made.field).toBe("body");
    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document).toMatchObject({ body: `Intro\n\n${made.link}\n`, status: "pending" });
    const listed = await call(listedSchema, "list_diagrams", { documentId });
    expect(listed.diagrams).toEqual([{ storageId: made.storageId, alt: "Map", field: "body" }]);
    const updated = await call(madeSchema, "update_diagram", {
      documentId,
      storageId: made.storageId,
      alt: "Map 2",
      scene: SCENE,
    });
    const body = (await t.run((ctx) => ctx.db.get(documentId)))?.body ?? "";
    expect(body).toContain(`![Map 2](mentat-file:${updated.storageId} "excalidraw")`);
    expect(body).not.toContain(made.storageId);
  });

  it("refuses a Document that is not a written Document", async () => {
    const { t, fail } = await setup();
    const documentId = await t.run((ctx) =>
      ctx.db.insert("documents", {
        userId: USER,
        url: "https://example.com",
        cleanUrl: "https://example.com",
        kind: "webPage",
        status: "ready",
      }),
    );
    expect(await fail("list_diagrams", { documentId })).toContain(DiagramError.NotWritten);
  });
});

describe("limits and checks", () => {
  it("refuses a bad target", async () => {
    const { call, fail, fact, written } = await setup();
    const factId = await fact();
    const documentId = await written();
    expect(await fail("list_diagrams", {})).toContain(DiagramError.NoTarget);
    expect(await fail("list_diagrams", { factId, documentId })).toContain(DiagramError.NoTarget);
    expect(await fail("create_diagram", { factId, field: "body", alt: "x", scene: SCENE })).toContain("field must be");
    expect(await call(listedSchema, "list_diagrams", { factId })).toMatchObject({ diagrams: [] });
  });

  it("refuses a scene with no element, too many elements, or a large scene, and stores no file", async () => {
    const { t, fail, fact } = await setup();
    const factId = await fact();
    expect(await fail("create_diagram", { factId, alt: "x", scene: { elements: [] } })).toBeTruthy();
    const many = Array.from({ length: 2001 }, (_, index) => ({ ...BOX, id: String(index) }));
    expect(await fail("create_diagram", { factId, alt: "x", scene: { elements: many } })).toBeTruthy();
    const large = { elements: [{ ...BOX, note: "x".repeat(500_000) }] };
    expect(await fail("create_diagram", { factId, alt: "x", scene: large })).toContain(DiagramError.SceneTooLarge);
    const files = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
    expect(files).toBe(0);
  });

  it("refuses a diagram when the user is at the file limit, and removes the file", async () => {
    const { t, fail, fact } = await setup();
    const factId = await fact();
    await t.run(async (ctx) => {
      const id = await ctx.storage.store(new Blob(["x"], { type: "image/svg+xml" }));
      await ctx.db.insert("editorFiles", { userId: USER, storageId: id, size: EDITOR_FILE_LIMITS.maxBytesPerUser });
    });
    expect(await fail("create_diagram", { factId, alt: "x", scene: SCENE })).toContain("limit");
    const files = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
    expect(files).toBe(1);
  });

  it("refuses a text that is too long, and removes the file", async () => {
    const { t, fail, fact } = await setup();
    const factId = await fact(USER, { back: "x".repeat(9_990) });
    expect(await fail("create_diagram", { factId, alt: "x", scene: SCENE })).toContain(DiagramError.TextTooLong);
    const files = await t.run(async (ctx) => (await ctx.db.system.query("_storage").collect()).length);
    expect(files).toBe(0);
  });

  it("refuses to update a diagram that the Fact does not link", async () => {
    const { call, fail, fact } = await setup();
    const one = await fact();
    const two = await fact();
    const made = await call(madeSchema, "create_diagram", { factId: one, alt: "A", scene: SCENE });
    expect(await fail("update_diagram", { factId: two, storageId: made.storageId, scene: SCENE })).toBeTruthy();
    expect(await fail("update_diagram", { factId: one, storageId: "nope", scene: SCENE })).toContain(
      DiagramError.NotYourDiagram,
    );
  });
});

describe("the user check", () => {
  it("does not let another user read or change a Fact, a Document or a diagram", async () => {
    const { t, call, fail, fact, written } = await setup();
    const factId = await fact();
    const documentId = await written();
    const made = await call(madeSchema, "create_diagram", { factId, alt: "Mine", scene: SCENE });
    const before = await t.run(async (ctx) => ({
      fact: await ctx.db.get(factId),
      files: await ctx.db.query("editorFiles").collect(),
    }));

    expect(await fail("list_diagrams", { factId }, OTHER_USER)).toContain(ErrorMessage.FactNotFound);
    expect(await fail("list_diagrams", { documentId }, OTHER_USER)).toContain(ErrorMessage.DocumentNotFound);
    expect(await fail("get_diagram", { storageId: made.storageId }, OTHER_USER)).toContain(DiagramError.NotYourDiagram);
    expect(await fail("create_diagram", { factId, alt: "x", scene: SCENE }, OTHER_USER)).toContain(
      ErrorMessage.FactNotFound,
    );
    expect(await fail("create_diagram", { documentId, alt: "x", scene: SCENE }, OTHER_USER)).toContain(
      ErrorMessage.DocumentNotFound,
    );
    expect(await fail("update_diagram", { factId, storageId: made.storageId, scene: SCENE }, OTHER_USER)).toContain(
      DiagramError.NotYourDiagram,
    );

    const after = await t.run(async (ctx) => ({
      fact: await ctx.db.get(factId),
      files: await ctx.db.query("editorFiles").collect(),
    }));
    expect(after).toEqual(before);
  });
});
