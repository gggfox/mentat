// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { Role } from "./lib";
import { DocumentKind, DocumentStatus } from "./library/document";
import { PICTURE_CONFIG } from "./library/picture";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");
const ADMIN = "admin-user";

async function setup() {
  const t = convexTest(schema, modules);
  await t.run((ctx) => ctx.db.insert("userRoles", { userId: ADMIN, role: Role.Admin }));
  return { t, admin: t.withIdentity({ subject: ADMIN }) };
}

const png = (size = 3) => new Blob([new Uint8Array(size)], { type: "image/png" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("OPENROUTER_API_KEY", "test-key");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("pictures.save", () => {
  it("saves a pending picture Document with the original file", async () => {
    const { t, admin } = await setup();
    const storageId = await t.run((ctx) => ctx.storage.store(png()));

    const { documentId } = await admin.mutation(api.pictures.save, {
      storageId,
      fileName: "map.png",
    });
    if (!documentId) throw new Error("no Document");

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document).toMatchObject({
      kind: DocumentKind.Picture,
      status: DocumentStatus.Pending,
      imageFileId: storageId,
      title: "map.png",
    });
  });

  it("deletes a file with a type that is not allowed", async () => {
    const { t, admin } = await setup();
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "application/pdf" })));
    const result = await admin.mutation(api.pictures.save, { storageId });
    expect(result.error).toContain("PNG");
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull();
  });

  it("deletes a file that is too large", async () => {
    const { t, admin } = await setup();
    const storageId = await t.run((ctx) => ctx.storage.store(png(PICTURE_CONFIG.maxImageBytes + 1)));
    const result = await admin.mutation(api.pictures.save, { storageId });
    expect(result.error).toContain("5 MB");
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull();
  });

  it("refuses a member", async () => {
    const { t } = await setup();
    const storageId = await t.run((ctx) => ctx.storage.store(png()));
    await expect(t.withIdentity({ subject: "member" }).mutation(api.pictures.save, { storageId })).rejects.toThrow();
  });
});

describe("documents.save with a picture link", () => {
  it("makes a picture Document", async () => {
    const { t, admin } = await setup();
    const { documentId } = await admin.mutation(api.documents.save, {
      url: "https://example.com/a.jpg",
    });
    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document?.kind).toBe(DocumentKind.Picture);
  });
});

describe("picturesDescribe.describe", () => {
  const answer = {
    choices: [
      {
        message: {
          content: JSON.stringify({
            title: "Flow",
            description: "Box A points to box B.",
            visible_text: "A B",
          }),
        },
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150, cost: 0.001 },
  };

  it("stores the text, records the cost, and links search to the original", async () => {
    const { t, admin } = await setup();
    const storageId = await t.run((ctx) => ctx.storage.store(png()));
    const { documentId } = await admin.mutation(api.pictures.save, { storageId });
    if (!documentId) throw new Error("no Document");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(answer)),
    );

    await t.action(internal.picturesDescribe.describe, { documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document?.title).toBe("Flow");
    expect(document?.textFileId).toBeDefined();
    const text = await t.run(async (ctx) => (await ctx.storage.get(document!.textFileId!))?.text());
    expect(text).toContain("Box A points to box B.");
    const events = await t.run((ctx) => ctx.db.query("usageEvents").collect());
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "vision",
      model: PICTURE_CONFIG.model,
      costUsd: 0.001,
      documentId,
    });
    const list = await admin.query(api.documents.list, {});
    expect(list[0].url).toContain("http");
  });

  const answerWith = (mermaid: string) => ({
    ...answer,
    choices: [
      {
        message: {
          content: JSON.stringify({
            title: "Flow",
            description: "Box A points to box B.",
            visible_text: "A B",
            mermaid,
          }),
        },
      },
    ],
  });

  it("stores the Mermaid text of a diagram in a separate file", async () => {
    const { t, admin } = await setup();
    const storageId = await t.run((ctx) => ctx.storage.store(png()));
    const { documentId } = await admin.mutation(api.pictures.save, { storageId });
    if (!documentId) throw new Error("no Document");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json(answerWith("flowchart LR\n  A --> B"))),
    );

    await t.action(internal.picturesDescribe.describe, { documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    if (!document?.diagramFileId || !document.textFileId) throw new Error("no files");
    const { diagramFileId, textFileId } = document;
    expect(await t.run(async (ctx) => (await ctx.storage.get(diagramFileId))?.text())).toBe("flowchart LR\n  A --> B");
    expect(await t.run(async (ctx) => (await ctx.storage.get(textFileId))?.text())).not.toContain("flowchart");
    const list = await admin.query(api.documents.list, {});
    expect(list.at(0)?.diagramUrl).toContain("http");
  });

  it("saves the description and stores no diagram for a photo or a bad Mermaid text", async () => {
    for (const mermaid of ["", "not a diagram", `flowchart LR\n${"a".repeat(PICTURE_CONFIG.maxMermaidLength)}`]) {
      const { t, admin } = await setup();
      const storageId = await t.run((ctx) => ctx.storage.store(png()));
      const { documentId } = await admin.mutation(api.pictures.save, { storageId });
      if (!documentId) throw new Error("no Document");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json(answerWith(mermaid))),
      );

      await t.action(internal.picturesDescribe.describe, { documentId });

      const document = await t.run((ctx) => ctx.db.get(documentId));
      expect(document?.diagramFileId).toBeUndefined();
      expect(document?.textFileId).toBeDefined();
      expect(document?.status).not.toBe(DocumentStatus.Failed);
    }
  });

  it("downloads a picture link and keeps the original", async () => {
    const { t, admin } = await setup();
    const { documentId } = await admin.mutation(api.documents.save, {
      url: "https://example.com/a.png",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("openrouter")
          ? Response.json(answer)
          : new Response(new Uint8Array(3), { headers: { "content-type": "image/png" } }),
      ),
    );

    await t.action(internal.picturesDescribe.describe, { documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document?.imageFileId).toBeDefined();
    expect(document?.textFileId).toBeDefined();
  });

  it("fails the Document and calls no model for a link that is not an image", async () => {
    const { t, admin } = await setup();
    const { documentId } = await admin.mutation(api.documents.save, {
      url: "https://example.com/a.png",
    });
    const fetchMock = vi.fn(async () => new Response("<html>", { headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", fetchMock);

    await t.action(internal.picturesDescribe.describe, { documentId });

    const document = await t.run((ctx) => ctx.db.get(documentId));
    expect(document?.status).toBe(DocumentStatus.Failed);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does nothing for a user who is not an admin", async () => {
    const { t } = await setup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const documentId = await t.run(async (ctx) => {
      const imageFileId = await ctx.storage.store(png());
      return await ctx.db.insert("documents", {
        userId: "member",
        url: "u",
        cleanUrl: "u",
        kind: DocumentKind.Picture,
        status: DocumentStatus.Pending,
        imageFileId,
      });
    });
    await t.action(internal.picturesDescribe.describe, { documentId });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
