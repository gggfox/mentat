// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { ErrorMessage, Role } from "./lib";
import schema from "./schema";
import {
  addModelUsage,
  enrich,
  recordError,
  safeMessage,
  type WideEvent,
  withWideEvent,
} from "./wideEvent";

const modules = import.meta.glob("./**/*.ts");

let lines: { level: "info" | "error"; event: WideEvent }[] = [];

beforeEach(() => {
  lines = [];
  vi.useFakeTimers();
  vi.spyOn(console, "info").mockImplementation((line: string) => {
    lines.push({ level: "info", event: JSON.parse(line) });
  });
  vi.spyOn(console, "error").mockImplementation((line: string) => {
    lines.push({ level: "error", event: JSON.parse(line) });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const unit = { kind: "action", function: "test:unit" } as const;

describe("withWideEvent", () => {
  it("logs one info event with the fields and the model totals", async () => {
    await withWideEvent(unit, async () => {
      enrich({ user: { id: "user-1" }, document: { id: "doc-1" } });
      enrich({ document: { chunk_count: 3 } });
      const usage = { model: "m", tokens: 10, costUsd: 0.5, costIsEstimate: false, durationMs: 2 };
      addModelUsage("embedding", usage);
      addModelUsage("embedding", { ...usage, costIsEstimate: true });
    });

    expect(lines).toHaveLength(1);
    expect(lines[0].level).toBe("info");
    expect(lines[0].event).toMatchObject({
      wide_event: 1,
      kind: "action",
      function: "test:unit",
      outcome: "success",
      user: { id: "user-1" },
      document: { id: "doc-1", chunk_count: 3 },
      embedding: { model: "m", calls: 2, tokens: 20, cost_usd: 1, cost_is_estimate: true, duration_ms: 4 },
    });
    expect(typeof lines[0].event.duration_ms).toBe("number");
  });

  it("logs one error event and throws again when the work fails", async () => {
    await expect(
      withWideEvent(unit, async () => {
        throw new Error("Fetch of https://example.com/a?token=x failed");
      })
    ).rejects.toThrow("Fetch of");

    expect(lines).toHaveLength(1);
    expect(lines[0].level).toBe("error");
    expect(lines[0].event).toMatchObject({
      outcome: "error",
      error: { type: "Error", message: "Fetch of [url] failed" },
    });
  });

  it("marks a known user error as client_error", async () => {
    await expect(
      withWideEvent(unit, async () => {
        throw new Error(ErrorMessage.DocumentNotFound);
      })
    ).rejects.toThrow();
    expect(lines[0].event.outcome).toBe("client_error");
  });

  it("marks a caught and recorded error as error", async () => {
    await withWideEvent(unit, async () => {
      recordError(new Error("The page has no text."));
    });
    expect(lines[0]).toMatchObject({
      level: "error",
      event: { outcome: "error", error: { message: "The page has no text." } },
    });
  });

  it("does nothing outside a unit of work", () => {
    enrich({ user: { id: "user-1" } });
    addModelUsage("tagging", { model: "m", tokens: 1, costUsd: 0, costIsEstimate: false, durationMs: 0 });
    expect(lines).toEqual([]);
  });
});

describe("safeMessage", () => {
  it("removes long hex values and limits the length", () => {
    expect(safeMessage(`key ${"a".repeat(32)}`)).toBe("key [redacted]");
    expect(safeMessage("x".repeat(900))).toHaveLength(500);
  });
});

describe("a Convex mutation", () => {
  it("logs one event with the user ID and the Document, and no link or note", async () => {
    const t = convexTest(schema, modules);
    await t.run((ctx) => ctx.db.insert("userRoles", { userId: "admin-user", role: Role.Admin }));

    const { documentId } = await t
      .withIdentity({ subject: "admin-user", email: "owner@example.com" })
      .mutation(api.documents.save, { url: "https://example.com/post", note: "private note" });

    const events = lines.filter((line) => line.event.function === "documents:save");
    expect(events).toHaveLength(1);
    expect(events[0].event).toMatchObject({
      kind: "mutation",
      outcome: "success",
      user: { id: "admin-user" },
      document: { id: documentId, kind: "webPage", duplicate: false },
    });
    const text = JSON.stringify(events[0].event);
    expect(text).not.toContain("example.com");
    expect(text).not.toContain("private note");
  });
});
