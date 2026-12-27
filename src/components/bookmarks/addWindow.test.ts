import { act, createElement } from "react";
import { getFunctionName } from "convex/server";
import { parseHTML } from "linkedom";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADD_PATH } from "@/lib/bookmarkDraft";

type FunctionRef = Parameters<typeof getFunctionName>[0];
type State = {
  signedIn: boolean;
  role: string | undefined;
  status: string;
  calls: [string, unknown][];
  navigations: unknown[];
};

const state = vi.hoisted((): State => ({ signedIn: true, role: "admin", status: "added", calls: [], navigations: [] }));

vi.mock("@tanstack/react-router", () => {
  const navigate = (target: unknown) => {
    state.navigations.push(target);
    return Promise.resolve();
  };
  return { useNavigate: () => navigate };
});
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: state.signedIn ? { user: { id: "u" } } : null, isPending: false }) },
}));
vi.mock("convex/react", () => ({
  useQuery: () => state.role,
  useQueries: () => ({}),
  useMutation: (ref: FunctionRef) => async (args: unknown) => {
    state.calls.push([getFunctionName(ref), args]);
    return { status: state.status, bookmark: { folder: ["Work"], title: "Saved title" } };
  },
}));

const LINK = "https://example.com/a?x=1";
const FRAGMENT = `#${new URLSearchParams({ url: LINK, title: "<img src=x>" })}`;

let root: Root | null = null;
let container: HTMLElement;
let storage: Map<string, string>;

async function open(hash: string) {
  const { window, document } = parseHTML("<!doctype html><html><body><div id='app'></div></body></html>");
  Object.defineProperty(window, "location", { value: { hash }, configurable: true });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  const app = document.getElementById("app");
  if (!app) throw new Error("no container");
  container = app;
  const { createRoot } = await import("react-dom/client");
  const { AddWindow } = await import("./AddWindow");
  await act(async () => {
    root = createRoot(container);
    root.render(createElement(AddWindow));
  });
}

async function close() {
  await act(async () => root?.unmount());
  root = null;
}

async function clickSave() {
  await act(async () => {
    container.querySelector("form")?.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  });
}

function field(label: string): string {
  const input = container.querySelector(`input[aria-label="${label}"]`);
  if (!input) throw new Error(`no field ${label}`);
  return input.getAttribute("value") ?? "";
}

beforeEach(() => {
  Object.assign(state, { signedIn: true, role: "admin", status: "added", calls: [], navigations: [] });
  storage = new Map();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});
afterEach(async () => {
  await close();
  vi.unstubAllGlobals();
});

describe("the add page", () => {
  it("fills the form and saves nothing before the click on Save", async () => {
    await open(FRAGMENT);
    expect(field("Link")).toBe(LINK);
    expect(field("Title")).toBe("<img src=x>");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(state.calls).toEqual([]);

    await clickSave();
    expect(state.calls).toEqual([
      ["bookmarks/mutations:add", { url: LINK, title: "<img src=x>", folder: [], tags: [] }],
    ]);
    expect(storage.size).toBe(0);
  });

  it("takes the link and the title out of the address", async () => {
    await open(FRAGMENT);
    expect(state.navigations).toEqual([{ to: ADD_PATH, replace: true }]);
  });

  it.each([
    ["added", "Added to Work: Saved title"],
    ["duplicate", "This link is already a Bookmark in Work: Saved title"],
    ["restored", "Restored from the Archive into Work: Saved title"],
  ])("shows the result %s", async (status, text) => {
    state.status = status;
    await open(FRAGMENT);
    await clickSave();
    expect(container.textContent).toContain(text);
    expect(container.textContent?.includes("The old title, folder and Tags stay")).toBe(status !== "added");
    expect(container.querySelector("form")).toBeNull();
  });

  it("keeps the link and the title through the sign-in, and returns only to the add page", async () => {
    state.signedIn = false;
    state.role = undefined;
    await open(FRAGMENT);
    expect(container.querySelector("form")).toBeNull();
    expect(state.navigations.at(-1)).toEqual({ to: "/sign-in", search: { redirect: ADD_PATH }, replace: true });
    expect(JSON.stringify(state.navigations)).not.toContain("example.com");
    await close();

    state.signedIn = true;
    state.role = "admin";
    await open("");
    expect(field("Link")).toBe(LINK);
    expect(field("Title")).toBe("<img src=x>");
    expect(state.calls).toEqual([]);
  });

  it("refuses a link that is not http or https, and does not put it in the form", async () => {
    await open(`#${new URLSearchParams({ url: "javascript:alert(1)", title: "T" })}`);
    expect(field("Link")).toBe("");
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("Mentat refused the link");
    expect(container.innerHTML).not.toContain("javascript:");
  });

  it("shows no form to a user who is not an admin", async () => {
    state.role = "member";
    await open(FRAGMENT);
    expect(container.querySelector("form")).toBeNull();
    expect(container.textContent).toContain("Only an admin can use Bookmarks");
  });
});
