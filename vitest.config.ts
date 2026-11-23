import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["convex/**/*.test.ts", "src/**/*.test.ts"],
    // Tests for Convex functions set `@vitest-environment edge-runtime` in the file.
    environment: "node",
    server: { deps: { inline: ["convex-test"] } },
  },
});
