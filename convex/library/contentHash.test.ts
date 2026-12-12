import { describe, expect, it } from "vitest";
import { hashText } from "./contentHash";

describe("hashText", () => {
  it("gives the known SHA-256 of an empty text", async () => {
    expect(await hashText("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  });

  it("gives the same hash for the same text and another hash for another text", async () => {
    expect(await hashText("page")).toBe(await hashText("page"));
    expect(await hashText("page")).not.toBe(await hashText("page 2"));
  });
});
