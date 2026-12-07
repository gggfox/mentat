import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["convex/**/*.test.ts", "src/**/*.test.ts", "tests/**/*.test.ts"],
    // Tests for Convex functions set `@vitest-environment edge-runtime` in the file.
    environment: "node",
    server: { deps: { inline: ["convex-test"] } },
    coverage: {
      provider: "v8",
      include: ["convex/**/*.ts", "src/**/*.ts"],
      exclude: ["**/*.test.ts", "convex/_generated/**", "**/*.d.ts", "src/routeTree.gen.ts"],
      reporter: ["text-summary", "json-summary"],
      // Floor from the run of 2026-12-06: lines 48.28, statements 46.32, functions 40.22, branches 38.35.
      thresholds: { lines: 48, statements: 46, functions: 40, branches: 38 },
    },
  },
});
