import { PostHog } from "posthog-node";
import { type AnalyticsConfig, runtimeAnalyticsConfig } from "@/lib/serverEnv";
import { scrubProperties } from "./scrub";

let client: PostHog | null | undefined;

export function createServerAnalytics(config: AnalyticsConfig | null): PostHog | null {
  if (!config) return null;
  const posthog = new PostHog(config.key, {
    host: config.host,
    enableExceptionAutocapture: true,
    flushAt: 20,
    flushInterval: 10_000,
    maxQueueSize: 1000,
    beforeSend: (event) => ({ ...event, properties: scrubProperties(event.properties ?? {}) }),
  });
  void posthog.register({ environment: config.environment, service: "app-server" });
  return posthog;
}

export function serverAnalytics(): PostHog | null {
  if (client === undefined) client = createServerAnalytics(runtimeAnalyticsConfig());
  return client;
}

export function captureServerError(error: unknown): void {
  if (error instanceof Error) serverAnalytics()?.captureException(error);
}

export async function withServerErrorCapture<T>(run: () => T | Promise<T>): Promise<T> {
  serverAnalytics();
  try {
    return await run();
  } catch (error) {
    captureServerError(error);
    throw error;
  }
}
