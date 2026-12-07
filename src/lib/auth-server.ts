import { convexBetterAuthReactStart } from "@convex-dev/better-auth/react-start";
import { serverEnv } from "./serverEnv";

let server: ReturnType<typeof convexBetterAuthReactStart> | undefined;

function authServer() {
  if (!server) {
    const env = serverEnv("VITE_CONVEX_URL", "VITE_CONVEX_SITE_URL");
    server = convexBetterAuthReactStart({
      convexUrl: env.VITE_CONVEX_URL,
      convexSiteUrl: env.VITE_CONVEX_SITE_URL,
    });
  }
  return server;
}

export const handler = (request: Request) => authServer().handler(request);
