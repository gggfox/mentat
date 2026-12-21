import { createMiddleware, createStart } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import {
  analyticsOrigins,
  buildSecurityHeaders,
  convexOrigins,
  generateNonce,
  rememberNonce,
} from "@/lib/securityHeaders";
import { runtimeAnalyticsConfig, serverEnv } from "@/lib/serverEnv";
import { withServerErrorCapture } from "@/lib/analytics/server";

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
  const analytics = analyticsOrigins(runtimeAnalyticsConfig()?.host);
  for (const [name, value] of Object.entries(buildSecurityHeaders(origins, nonce, analytics))) {
    setResponseHeader(name, value);
  }
  return next();
});

const requestErrorCapture = createMiddleware().server(({ next }) => withServerErrorCapture(() => next()));

const functionErrorCapture = createMiddleware({ type: "function" }).server(({ next }) =>
  withServerErrorCapture(() => next()),
);

export const startInstance = createStart(() => ({
  requestMiddleware: [requestErrorCapture, securityHeadersMiddleware],
  functionMiddleware: [functionErrorCapture],
}));
