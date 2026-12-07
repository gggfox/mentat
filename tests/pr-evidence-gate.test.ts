import { describe, expect, it } from "vitest";
import { evidenceGate, isUiPath, showsImage, waiverReason } from "../scripts/pr-evidence-gate.ts";

const IMAGE = "![after](https://github.com/user-attachments/assets/1a2b-3c)";

describe("isUiPath", () => {
  it.each([
    "src/components/Button.tsx",
    "src/routes/index.tsx",
    "src/routes/a/b.tsx",
    "src/styles/app.css",
    "public/logo.png",
    "public/icons/a.svg",
  ])("matches %s", (path) => expect(isUiPath(path)).toBe(true));

  it.each([
    "src/lib/util.ts",
    "src/components/Button.test.ts",
    "convex/schema.ts",
    "src/other/app.css",
    "public/robots.txt",
    "README.md",
  ])("does not match %s", (path) => expect(isUiPath(path)).toBe(false));
});

describe("showsImage", () => {
  it("accepts a Markdown image, an img tag and an attachment link", () => {
    expect(showsImage("![a](https://example.com/a.png)")).toBe(true);
    expect(showsImage('<img src="https://example.com/a.png">')).toBe(true);
    expect(showsImage("https://github.com/user-attachments/assets/abc-123")).toBe(true);
  });

  it("ignores images in comments and code", () => {
    expect(showsImage("<!-- ![a](https://example.com/a.png) -->")).toBe(false);
    expect(showsImage("`![a](https://example.com/a.png)`")).toBe(false);
    expect(showsImage("```\n![a](https://example.com/a.png)\n```")).toBe(false);
  });

  it("rejects text and local paths", () => {
    expect(showsImage("A screenshot is coming.")).toBe(false);
    expect(showsImage("![a](./a.png)")).toBe(false);
  });
});

describe("waiverReason", () => {
  it("returns the reason", () => {
    expect(waiverReason("no-visual-change: rename only", "no-visual-change")).toBe("rename only");
  });

  it("ignores an empty reason and a comment", () => {
    expect(waiverReason("no-visual-change:", "no-visual-change")).toBeNull();
    expect(waiverReason("<!-- no-visual-change: x -->", "no-visual-change")).toBeNull();
  });
});

describe("evidenceGate", () => {
  const ui = ["src/components/A.tsx"];

  it("passes when no UI file changes", () => {
    expect(evidenceGate({ author: "a", files: ["convex/x.ts"], body: "" }).pass).toBe(true);
  });

  it("fails when a UI file changes and the body has no image", () => {
    const out = evidenceGate({ author: "a", files: ui, body: "text" });
    expect(out.pass).toBe(false);
    expect(out.message).toContain("src/components/A.tsx");
  });

  it("passes with an image", () => {
    expect(evidenceGate({ author: "a", files: ui, body: IMAGE }).pass).toBe(true);
  });

  it("passes with the waiver line", () => {
    expect(evidenceGate({ author: "a", files: ui, body: "no-visual-change: types only" }).pass).toBe(true);
  });

  it("passes for a bot author", () => {
    expect(evidenceGate({ author: "dependabot[bot]", files: ui, body: "" }).pass).toBe(true);
  });

  it("lists at most 10 files", () => {
    const files = Array.from({ length: 12 }, (_, i) => `src/components/C${i}.tsx`);
    expect(evidenceGate({ author: "a", files, body: "" }).message).toContain("and 2 more");
  });
});
