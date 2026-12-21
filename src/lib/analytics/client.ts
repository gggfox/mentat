import type { CaptureResult, PostHog } from "posthog-js";
import type { AnalyticsConfig } from "@/lib/serverEnv";
import { scrubProperties } from "./scrub";

let started: Promise<PostHog | null> | null = null;

export function scrubCapture(event: CaptureResult | null): CaptureResult | null {
  if (!event) return null;
  const { $set: _set, $set_once: _setOnce, ...rest } = event;
  return { ...rest, properties: scrubProperties(event.properties) };
}

async function load(config: AnalyticsConfig): Promise<PostHog> {
  const { default: posthog } = await import("posthog-js/no-external");
  posthog.init(config.key, {
    api_host: config.host,
    defaults: "2026-06-25",
    capture_pageview: "history_change",
    capture_exceptions: true,
    autocapture: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_external_dependency_loading: true,
    advanced_disable_flags: true,
    person_profiles: "identified_only",
    mask_all_text: true,
    mask_all_element_attributes: true,
    before_send: scrubCapture,
  });
  posthog.register({ environment: config.environment });
  return posthog;
}

export function startClientAnalytics(config: AnalyticsConfig | null): void {
  if (!config || started) return;
  started = load(config).catch(() => null);
}

export function captureClientError(error: unknown): void {
  if (!started) return;
  void started.then((posthog) => posthog?.captureException(error));
}
