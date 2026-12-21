import { describe, expect, it } from "vitest";
import { analyticsOrigins, buildCsp, convexOrigins } from "@/lib/securityHeaders";
import { analyticsConfig } from "@/lib/serverEnv";
import { createServerAnalytics } from "./server";

describe("analyticsConfig", () => {
  it("is off when no key is set", () => {
    expect(analyticsConfig({})).toBeNull();
    expect(analyticsConfig({ POSTHOG_KEY: "" })).toBeNull();
  });

  it("uses the default host and the app environment", () => {
    expect(analyticsConfig({ POSTHOG_KEY: "phc_test", APP_ENV: "staging" })).toEqual({
      key: "phc_test",
      host: "https://us.i.posthog.com",
      environment: "staging",
    });
  });

  it("reads a custom host without a trailing slash", () => {
    expect(analyticsConfig({ POSTHOG_KEY: "phc_test", POSTHOG_HOST: "https://eu.i.posthog.com/" })?.host).toBe(
      "https://eu.i.posthog.com",
    );
  });

  it("is off when the host is not a valid https URL", () => {
    expect(analyticsConfig({ POSTHOG_KEY: "phc_test", POSTHOG_HOST: "not a url" })).toBeNull();
    expect(analyticsConfig({ POSTHOG_KEY: "phc_test", POSTHOG_HOST: "http://eu.i.posthog.com" })).toBeNull();
  });
});

describe("analytics CSP origins", () => {
  it("adds nothing when analytics is off", () => {
    expect(analyticsOrigins(null)).toEqual([]);
  });

  it("allows the PostHog host and its assets host in connect-src", () => {
    const csp = buildCsp(convexOrigins({}), "abc", analyticsOrigins("https://eu.i.posthog.com"));
    expect(csp).toContain("https://eu.i.posthog.com https://eu-assets.i.posthog.com");
  });

  it("allows a custom host only", () => {
    expect(analyticsOrigins("https://ph.example.com")).toEqual(["https://ph.example.com"]);
  });
});

describe("server analytics", () => {
  it("is off when no key is set", () => {
    expect(createServerAnalytics(null)).toBeNull();
  });
});
