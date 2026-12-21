import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted((): { role: string | null | undefined } => ({ role: undefined }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Outlet: () => null,
  useMatches: () => [{ pathname: "/" }],
  useLocation: (options?: { select?: (location: { pathname: string }) => unknown }) =>
    options?.select ? options.select({ pathname: "/" }) : { pathname: "/" },
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
  useNavigate: () => () => undefined,
  Link: ({ children, to }: { children: ReactNode; to: string }) => createElement("a", { href: to }, children),
}));
vi.mock("convex/react", () => ({ useQuery: () => state.role }));
vi.mock("@/lib/auth-client", () => ({
  authClient: { useSession: () => ({ data: { user: { id: "user-1" } }, isPending: false }) },
}));
vi.mock("@/components/shell/useTabSwipe", () => ({ useTabSwipe: () => undefined }));

const { Route } = await import("@/routes/_tabs");

function hasComponent(value: unknown): value is { options: { component: () => ReactNode } } {
  return typeof value === "object" && value !== null && "options" in value;
}

function renderTabs(): string {
  if (!hasComponent(Route)) throw new Error("The _tabs route has no component");
  return renderToStaticMarkup(createElement(Route.options.component));
}

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => items.delete(key),
    setItem: (key, value) => items.set(key, value),
  };
}

describe("tab bar Library tab", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", memoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps the Library tab while the Role loads again for a known admin", () => {
    state.role = "admin";
    expect(renderTabs()).toContain('href="/library"');

    state.role = undefined;
    expect(renderTabs()).toContain('href="/library"');
  });

  it("hides the Library tab for a member", () => {
    state.role = "member";
    expect(renderTabs()).not.toContain('href="/library"');
  });

  it("hides the Library tab after the Role changes from admin to member", () => {
    state.role = "admin";
    renderTabs();
    state.role = "member";
    renderTabs();

    state.role = undefined;
    expect(renderTabs()).not.toContain('href="/library"');
  });
});
