import { z } from "zod";
import { type EnvSource, parseEnv, type EnvOf } from "../../convex/env";

const SERVER_ENV_SHAPE = {
  VITE_CONVEX_URL: z.url(),
  VITE_CONVEX_SITE_URL: z.url(),
  APP_ENV: z.string().min(1).default("dev"),
  SHOW_ERROR_DETAIL: z.enum(["true", "false"]).default("false"),
  SOURCE_COMMIT: z.string().min(1).optional(),
  POSTHOG_KEY: z.string().min(1).optional(),
  POSTHOG_HOST: z.url({ protocol: /^https$/ }).default("https://us.i.posthog.com"),
};

type ServerEnvName = keyof typeof SERVER_ENV_SHAPE;

const HINT = "Set each one in `.env.local`, or in the runtime env of the app.";

export function serverEnv<K extends ServerEnvName>(...names: K[]): EnvOf<typeof SERVER_ENV_SHAPE, K> {
  return parseEnv(SERVER_ENV_SHAPE, process.env, names, HINT);
}

export type PublicConfig = { convexUrl: string };

export function publicConfig(source: EnvSource): PublicConfig {
  const env = parseEnv(SERVER_ENV_SHAPE, source, ["VITE_CONVEX_URL"], HINT);
  return { convexUrl: env.VITE_CONVEX_URL };
}

export type AnalyticsConfig = { key: string; host: string; environment: string };

export function analyticsConfig(source: EnvSource): AnalyticsConfig | null {
  try {
    const env = parseEnv(SERVER_ENV_SHAPE, source, ["POSTHOG_KEY", "POSTHOG_HOST", "APP_ENV"], HINT);
    if (!env.POSTHOG_KEY) return null;
    return { key: env.POSTHOG_KEY, host: env.POSTHOG_HOST.replace(/\/+$/, ""), environment: env.APP_ENV };
  } catch {
    return null;
  }
}

let runtimeAnalytics: { config: AnalyticsConfig | null } | undefined;

export function runtimeAnalyticsConfig(): AnalyticsConfig | null {
  if (runtimeAnalytics) return runtimeAnalytics.config;
  const config = analyticsConfig(process.env);
  if (!config && process.env["POSTHOG_KEY"])
    console.warn("PostHog analytics is off: POSTHOG_HOST or APP_ENV is not valid.");
  runtimeAnalytics = { config };
  return config;
}
