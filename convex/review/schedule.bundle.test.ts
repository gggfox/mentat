import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

describe("schedule bundle", () => {
  it("has no dynamic import, because the Convex runtime rejects it", async () => {
    const result = await build({
      entryPoints: [fileURLToPath(new URL("./schedule.ts", import.meta.url))],
      bundle: true,
      format: "esm",
      platform: "browser",
      splitting: true,
      outdir: "out",
      write: false,
      logLevel: "silent",
    });

    const dynamicImports = result.outputFiles
      .filter((file) => /\bimport\(/.test(file.text))
      .map((file) => file.path);
    expect(dynamicImports).toEqual([]);
  });
});
