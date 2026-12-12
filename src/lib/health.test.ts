import { describe, expect, it, vi } from "vitest";
import { healthResponse, readRelease } from "./health";

describe("health", () => {
  it("answers ok with the release", async () => {
    const response = healthResponse({ sha: "abc123", env: "staging" }, "GET");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ ok: true, sha: "abc123", env: "staging" });
  });

  it("sends no body for HEAD", async () => {
    const response = healthResponse({ sha: null, env: "dev" }, "HEAD");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });

  it("reads the release from the environment", () => {
    vi.stubEnv("APP_ENV", "prod");
    vi.stubEnv("SOURCE_COMMIT", "deadbeef");
    expect(readRelease()).toEqual({ sha: "deadbeef", env: "prod" });
    vi.unstubAllEnvs();
  });

  it("defaults to dev with no commit", () => {
    vi.stubEnv("APP_ENV", "");
    vi.stubEnv("SOURCE_COMMIT", "");
    expect(readRelease()).toEqual({ sha: null, env: "dev" });
    vi.unstubAllEnvs();
  });
});
