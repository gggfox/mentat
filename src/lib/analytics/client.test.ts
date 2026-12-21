import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CaptureResult } from "posthog-js";

const init = vi.fn();
const register = vi.fn();
const captureException = vi.fn();
const imported = vi.fn();

vi.mock("posthog-js/no-external", () => {
  imported();
  return { default: { init, register, captureException } };
});

let client: typeof import("./client");

const CONFIG = { key: "phc_test", host: "https://us.i.posthog.com", environment: "staging" };

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  client = await import("./client");
});

describe("client analytics", () => {
  it("does not load PostHog when no key is set", async () => {
    client.startClientAnalytics(null);
    client.captureClientError(new Error("boom"));
    await vi.dynamicImportSettled();
    expect(imported).not.toHaveBeenCalled();
    expect(init).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it("captures page views and exceptions, with autocapture and recording off", async () => {
    client.startClientAnalytics(CONFIG);
    client.startClientAnalytics(CONFIG);
    await vi.waitFor(() => expect(init).toHaveBeenCalledTimes(1));
    expect(init).toHaveBeenCalledWith(
      "phc_test",
      expect.objectContaining({
        api_host: "https://us.i.posthog.com",
        capture_pageview: "history_change",
        capture_exceptions: true,
        autocapture: false,
        disable_session_recording: true,
        disable_external_dependency_loading: true,
        before_send: client.scrubCapture,
      }),
    );
    expect(register).toHaveBeenCalledWith({ environment: "staging" });
  });

  it("sends a route error to PostHog", async () => {
    client.startClientAnalytics(CONFIG);
    const error = new Error("boom");
    client.captureClientError(error);
    await vi.waitFor(() => expect(captureException).toHaveBeenCalledWith(error));
  });
});

describe("scrubCapture", () => {
  it("drops person properties and scrubs event properties", () => {
    const event: CaptureResult = {
      uuid: "0193b8f2-6d1e-7a3c-9f00-1a2b3c4d5e6f",
      event: "$pageview",
      properties: { $current_url: "https://mentat.gggfox.com/sign-in?email=owner@example.com" },
      $set: { email: "owner@example.com" },
    };
    const result = client.scrubCapture(event);
    expect(result).not.toHaveProperty("$set");
    expect(result?.properties["$current_url"]).toBe("https://mentat.gggfox.com/sign-in");
    expect(client.scrubCapture(null)).toBeNull();
  });
});
