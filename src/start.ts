import { createMiddleware, createStart } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { buildSecurityHeaders, convexOrigins, generateNonce, rememberNonce } from "@/lib/securityHeaders";
import { serverEnv } from "@/lib/serverEnv";

function runtimeConvexOrigins() {
  try {
    return convexOrigins(serverEnv("VITE_CONVEX_URL", "VITE_CONVEX_SITE_URL"));
  } catch {
    return convexOrigins({});
  }
}

const securityHeadersMiddleware = createMiddleware().server(({ next }) => {
  const nonce = generateNonce();
  rememberNonce(getRequest(), nonce);
  const origins = runtimeConvexOrigins();
  for (const [name, value] of Object.entries(buildSecurityHeaders(origins, nonce))) {
    setResponseHeader(name, value);
  }
  return next();
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeadersMiddleware],
}));
