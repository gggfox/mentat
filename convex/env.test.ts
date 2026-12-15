import { afterEach, describe, expect, it, vi } from "vitest";
import { CONVEX_ENV_SHAPE, convexEnv, EnvError, flagEnabled, parseConvexEnv } from "./env";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseConvexEnv", () => {
  it("returns the named variables", () => {
    const env = parseConvexEnv({ SITE_URL: "http://localhost:3000", OPENROUTER_API_KEY: "key" }, [
      "SITE_URL",
      "OPENROUTER_API_KEY",
    ]);
    expect(env).toEqual({ SITE_URL: "http://localhost:3000", OPENROUTER_API_KEY: "key" });
  });

  it("names each missing or bad variable and never shows a value", () => {
    const parse = () =>
      parseConvexEnv({ SITE_URL: "not-a-secret-url", RESEND_API_KEY: "" }, [
        "SITE_URL",
        "RESEND_API_KEY",
        "OPENROUTER_API_KEY",
      ]);
    expect(parse).toThrow(EnvError);
    expect(parse).toThrow(
      "Bad environment variables: SITE_URL (not valid), RESEND_API_KEY (missing), OPENROUTER_API_KEY (missing).",
    );
    expect(parse).not.toThrow(/not-a-secret-url/);
  });

  it("uses the default sender when EMAIL_FROM is not set", () => {
    expect(parseConvexEnv({}, ["EMAIL_FROM"])).toEqual({
      EMAIL_FROM: "onboarding@resend.dev",
    });
  });

  it("checks only the named variables", () => {
    expect(() => parseConvexEnv({ OPENROUTER_API_KEY: "key" }, ["OPENROUTER_API_KEY"])).not.toThrow();
  });
});

describe("convexEnv", () => {
  it("reads the variables at call time", () => {
    vi.stubEnv("OPENROUTER_API_KEY", "first");
    expect(convexEnv("OPENROUTER_API_KEY").OPENROUTER_API_KEY).toBe("first");
    vi.stubEnv("OPENROUTER_API_KEY", "second");
    expect(convexEnv("OPENROUTER_API_KEY").OPENROUTER_API_KEY).toBe("second");
  });
});

describe("OCR engine variables", () => {
  it("defaults to the openrouter engine", () => {
    expect(parseConvexEnv({}, ["OCR_ENGINE"])).toEqual({ OCR_ENGINE: "openrouter" });
  });

  it("accepts the docling engine and refuses an unknown one", () => {
    expect(parseConvexEnv({ OCR_ENGINE: "docling" }, ["OCR_ENGINE"])).toEqual({ OCR_ENGINE: "docling" });
    expect(() => parseConvexEnv({ OCR_ENGINE: "other" }, ["OCR_ENGINE"])).toThrow("OCR_ENGINE (not valid)");
  });
});

describe("feature flags", () => {
  const flags = Object.entries(CONVEX_ENV_SHAPE).filter(([name]) => name.endsWith("_ENABLED"));

  it("has at least one flag to check", () => {
    expect(flags.length).toBeGreaterThan(0);
  });

  it.each(flags)("%s is off when it is not set", (_name, schema) => {
    expect(schema.parse(undefined)).toBe("false");
  });

  it.each(flags)("%s accepts only true or false", (_name, schema) => {
    expect(schema.parse("true")).toBe("true");
    expect(schema.parse("false")).toBe("false");
    for (const value of ["1", "yes", "TRUE", "on"]) expect(schema.safeParse(value).success).toBe(false);
  });

  it("flagEnabled is true only for the value true", () => {
    vi.stubEnv("REFRESH_ENABLED", undefined);
    expect(flagEnabled("REFRESH_ENABLED")).toBe(false);
    vi.stubEnv("REFRESH_ENABLED", "false");
    expect(flagEnabled("REFRESH_ENABLED")).toBe(false);
    vi.stubEnv("REFRESH_ENABLED", "true");
    expect(flagEnabled("REFRESH_ENABLED")).toBe(true);
  });
});
