import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { publicConfig } from "../src/lib/serverEnv";

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [relative(root, path)] : [];
  });
}

describe("one image serves staging and production", () => {
  it("does not bake a Convex URL into the image", () => {
    expect(read("Dockerfile")).not.toMatch(/VITE_CONVEX/);
    expect(read(".github/workflows/image.yml")).not.toMatch(/VITE_CONVEX/);
  });

  it("does not read the Convex URL from the build env in the client", () => {
    const baked = sourceFiles(join(root, "src")).filter((path) => /import\.meta\.env/.test(read(path)));
    expect(baked).toEqual([]);
  });

  it("gives the client the Convex URL of the runtime env", () => {
    expect(publicConfig({ VITE_CONVEX_URL: "https://staging-one.convex.cloud" })).toEqual({
      convexUrl: "https://staging-one.convex.cloud",
    });
    expect(() => publicConfig({})).toThrow(/VITE_CONVEX_URL/);
  });
});

describe("each environment has its own Convex deployment", () => {
  const deploy = read(".github/workflows/deploy.yml");

  it("deploys the Convex functions with the deploy key of the environment", () => {
    expect(deploy).toMatch(/CONVEX_DEPLOY_KEY: \$\{\{ secrets\.CONVEX_DEPLOY_KEY \}\}/);
    expect(deploy).toMatch(/pnpm exec convex deploy/);
  });

  it("deploys the functions before the image", () => {
    expect(deploy.indexOf("pnpm exec convex deploy")).toBeLessThan(
      deploy.indexOf("run: bash .github/scripts/release.sh\n"),
    );
  });

  it("checks that Dokploy answers before it deploys the functions", () => {
    const preflight = deploy.indexOf("run: bash .github/scripts/release.sh preflight");
    expect(preflight).toBeGreaterThan(-1);
    expect(preflight).toBeLessThan(deploy.indexOf("pnpm exec convex deploy"));
  });

  it("finds the rollback target before it deploys the functions", () => {
    const previous = deploy.indexOf("bash .github/scripts/release.sh previous");
    expect(previous).toBeGreaterThan(-1);
    expect(previous).toBeLessThan(deploy.indexOf("pnpm exec convex deploy"));
    expect(deploy).not.toMatch(/\|\| true/);
  });

  it("fails the smoke check when the auth endpoint does not answer", () => {
    expect(read("scripts/smoke.sh")).toMatch(/\/api\/auth\/get-session/);
  });
});
