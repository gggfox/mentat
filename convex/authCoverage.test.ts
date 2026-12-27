// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorMessage } from "./lib";
import { PUBLIC_FUNCTION_ALLOWLIST, PUBLIC_ROUTE_ALLOWLIST } from "./publicAllowlist";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

const ADMIN_FUNCTIONS = [
  "accessTokens:create",
  "accessTokens:list",
  "accessTokens:revoke",
  "bookmarks/history:list",
  "bookmarks/imports:importBatch",
  "bookmarks/mutations:add",
  "bookmarks/mutations:edit",
  "bookmarks/mutations:move",
  "bookmarks/mutations:remove",
  "bookmarks/mutations:restore",
  "bookmarks/queries:folders",
  "bookmarks/queries:list",
  "bookmarks/queries:listArchived",
  "bookmarks/queries:search",
  "chunks:search",
  "documents:list",
  "documents:refresh",
  "documents:remove",
  "documents:retry",
  "documents:save",
  "documents:setTags",
  "documents:suggestTags",
  "documentsEpub:addPictures",
  "documentsEpub:finishUpload",
  "documentsEpub:generatePictureUrls",
  "documentsEpub:register",
  "documentsEpub:stopUpload",
  "documentsPdf:generateUploadUrl",
  "documentsPdf:register",
  "factArchive:deleteForever",
  "factProposals:accept",
  "factProposals:flag",
  "factProposals:forDocument",
  "factProposals:make",
  "factProposals:reject",
  "oauth/consent:approve",
  "oauth/consent:deny",
  "oauth/consent:getRequest",
  "oauth/consent:listGrants",
  "oauth/consent:revokeGrant",
  "pictures:generateUploadUrl",
  "pictures:save",
  "study/history:book",
  "study/history:books",
  "study/history:current",
  "study/records:remove",
  "study/records:update",
  "tags:list",
  "tags:merge",
  "usage:summary",
  "written:create",
  "written:get",
  "written:update",
];

type Kind = "query" | "mutation" | "action";

type PublicFunction = {
  name: string;
  kind: Kind;
  exportArgs: () => string;
};

type ValidatorJson = {
  type: string;
  tableName?: string;
  value?: unknown;
};

type ObjectFieldsJson = Record<string, { fieldType: ValidatorJson; optional: boolean }>;

function sampleValue(validator: ValidatorJson): unknown {
  switch (validator.type) {
    case "string":
      return "x";
    case "number":
      return 1;
    case "bigint":
      return 1n;
    case "boolean":
      return false;
    case "null":
    case "any":
      return null;
    case "bytes":
      return new ArrayBuffer(0);
    case "id":
      return `1${validator.tableName}`;
    case "literal":
      return validator.value;
    case "array":
    case "record":
      return validator.type === "array" ? [] : {};
    case "union":
      return sampleValue((validator.value as ValidatorJson[])[0]);
    case "object":
      return Object.fromEntries(
        Object.entries(validator.value as ObjectFieldsJson)
          .filter(([, field]) => !field.optional)
          .map(([key, field]) => [key, sampleValue(field.fieldType)]),
      );
    default:
      throw new Error(`No sample value for validator type ${validator.type}`);
  }
}

function sampleArgs(fn: PublicFunction): Record<string, unknown> {
  const validator = JSON.parse(fn.exportArgs()) as ValidatorJson;
  return validator.type === "any" ? {} : (sampleValue(validator) as Record<string, unknown>);
}

function kindOf(value: Record<string, unknown>): Kind | null {
  if (value["isQuery"]) return "query";
  if (value["isMutation"]) return "mutation";
  if (value["isAction"]) return "action";
  return null;
}

async function listPublicFunctions(): Promise<PublicFunction[]> {
  const found: PublicFunction[] = [];
  for (const [path, load] of Object.entries(modules)) {
    if (/\/_generated\/|\.test\.ts$|\.config\.ts$/.test(path)) continue;
    const modulePath = path.slice("./".length, -".ts".length);
    const exports = (await load()) as Record<string, unknown>;
    for (const [exportName, value] of Object.entries(exports)) {
      if (typeof value !== "function") continue;
      const fn = value as unknown as Record<string, unknown>;
      const kind = kindOf(fn);
      if (!kind || !fn["isPublic"]) continue;
      found.push({
        name: `${modulePath}:${exportName}`,
        kind,
        exportArgs: fn["exportArgs"] as () => string,
      });
    }
  }
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

type Caller = Pick<ReturnType<typeof convexTest>, "query" | "mutation" | "action">;

function call(t: Caller, fn: PublicFunction, args: Record<string, unknown>): Promise<unknown> {
  switch (fn.kind) {
    case "query":
      return t.query(makeFunctionReference<"query">(fn.name), args);
    case "mutation":
      return t.mutation(makeFunctionReference<"mutation">(fn.name), args);
    case "action":
      return t.action(makeFunctionReference<"action">(fn.name), args);
  }
}

async function rejection(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "no error";
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", "http://localhost:3000");
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("A function called fetch before its auth check");
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("each public function", () => {
  it("refuses a caller who is not signed in, or is on the allow-list", async () => {
    const t = convexTest(schema, modules);
    const functions = await listPublicFunctions();
    expect(functions.length).toBeGreaterThan(0);

    const failures: string[] = [];
    for (const fn of functions) {
      if (fn.name in PUBLIC_FUNCTION_ALLOWLIST) continue;
      const message = await rejection(call(t, fn, sampleArgs(fn)));
      if (!message.includes(ErrorMessage.NotAuthenticated)) {
        failures.push(`${fn.name}: ${message}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("refuses a member when it costs money, and only then", async () => {
    const t = convexTest(schema, modules);
    const member = t.withIdentity({ subject: "member-user" });
    const functions = await listPublicFunctions();

    const refusesMember: string[] = [];
    for (const fn of functions) {
      if (fn.name in PUBLIC_FUNCTION_ALLOWLIST) continue;
      const message = await rejection(call(member, fn, sampleArgs(fn)));
      if (message.includes(ErrorMessage.NotAuthorized)) {
        refusesMember.push(fn.name);
      }
    }
    expect(refusesMember).toEqual(ADMIN_FUNCTIONS);
  });
});

describe("the allow-lists", () => {
  it("name only functions and routes that exist", async () => {
    const http = (await import("./http")).default;
    const functionNames = (await listPublicFunctions()).map((fn) => fn.name);
    const routes = http.getRoutes().map(([path, method]) => `${method} ${path}`);
    for (const name of Object.keys(PUBLIC_FUNCTION_ALLOWLIST)) {
      expect(functionNames).toContain(name);
    }
    for (const route of Object.keys(PUBLIC_ROUTE_ALLOWLIST)) {
      expect(routes).toContain(route);
    }
  });
});

describe("each HTTP route", () => {
  it("refuses a request with no token or a wrong token, or is on the allow-list", async () => {
    const t = convexTest(schema, modules);
    const http = (await import("./http")).default;

    const failures: string[] = [];
    for (const [path, method] of http.getRoutes()) {
      const route = `${method} ${path}`;
      if (route in PUBLIC_ROUTE_ALLOWLIST) continue;
      const url = path.replace(/\*$/, "probe");
      for (const authorization of [null, "Bearer wrong-token", "Basic abc"]) {
        const response = await t.fetch(url, {
          method,
          headers: authorization ? { Authorization: authorization } : {},
          ...(method === "POST" ? { body: "{}" } : {}),
        });
        if (response.status !== 401) {
          failures.push(`${route} with ${authorization}: ${response.status}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
