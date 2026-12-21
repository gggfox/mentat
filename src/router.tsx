import { createRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { requestNonce } from "@/lib/securityHeaders";
import { routeTree } from "./routeTree.gen";

const currentNonce = createIsomorphicFn()
  .server(() => requestNonce(getRequest()))
  .client(() => undefined);

export function getRouter() {
  const nonce = currentNonce();
  const router = createRouter({
    routeTree,
    defaultPreload: "intent",
    scrollRestoration: true,
    ...(nonce ? { ssr: { nonce } } : {}),
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
