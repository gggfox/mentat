import { afterEach, describe, expect, it, vi } from "vitest";
import {
  callVisionModel,
  isAllowedImageType,
  isImageContentType,
  isPictureLink,
  parsePictureDescription,
  PICTURE_CONFIG,
  pictureText,
  validMermaid,
} from "./picture";

afterEach(() => vi.unstubAllGlobals());

describe("isPictureLink", () => {
  it("detects a picture by the file extension", () => {
    expect(isPictureLink("https://example.com/a/b.PNG?x=1")).toBe(true);
    expect(isPictureLink("https://example.com/post")).toBe(false);
    expect(isPictureLink("not a link")).toBe(false);
  });
});

describe("content types", () => {
  it("allows only the listed picture types", () => {
    expect(isAllowedImageType("image/png; charset=x")).toBe(true);
    expect(isAllowedImageType("image/svg+xml")).toBe(false);
    expect(isImageContentType("image/svg+xml")).toBe(true);
    expect(isImageContentType("text/html")).toBe(false);
  });
});

describe("parsePictureDescription", () => {
  it("parses the answer and makes Sections", () => {
    const result = parsePictureDescription(
      JSON.stringify({ title: " Chart ", description: "A box.", visible_text: "Hi" }),
    );
    expect(result.title).toBe("Chart");
    expect(pictureText(result)).toBe("## Description\n\nA box.\n\n## Visible text\n\nHi");
  });

  it("omits the visible text Section when there is no text", () => {
    const text = pictureText({ title: "", description: "A cat.", visibleText: "" });
    expect(text).toBe("## Description\n\nA cat.");
  });

  it("refuses bad answers", () => {
    expect(() => parsePictureDescription("no")).toThrow("not valid JSON");
    expect(() => parsePictureDescription("{}")).toThrow("schema");
    expect(() => parsePictureDescription(JSON.stringify({ title: "", description: " ", visible_text: "" }))).toThrow(
      "no text",
    );
  });
});

describe("mermaid", () => {
  const parse = (mermaid?: string) =>
    parsePictureDescription(JSON.stringify({ title: "T", description: "D", visible_text: "", mermaid }));

  it("keeps a valid Mermaid text", () => {
    expect(parse(" flowchart LR\n  A --> B ").mermaid).toBe("flowchart LR\n  A --> B");
  });

  it("drops an empty text, a missing text, and a bad start", () => {
    expect(parse("").mermaid).toBeUndefined();
    expect(parse(undefined).mermaid).toBeUndefined();
    expect(parse("This is a photo of a cat").mermaid).toBeUndefined();
    expect(parse("```mermaid\nflowchart LR\n```").mermaid).toBeUndefined();
  });

  it("drops a text over the limit and keeps a text at the limit", () => {
    const head = "flowchart LR\n";
    expect(validMermaid(head + "a".repeat(PICTURE_CONFIG.maxMermaidLength - head.length))).toBeDefined();
    expect(validMermaid(head + "a".repeat(PICTURE_CONFIG.maxMermaidLength))).toBeUndefined();
  });

  it("does not change the search text", () => {
    const withDiagram = parse("flowchart LR\n  A --> B");
    expect(pictureText(withDiagram)).toBe("## Description\n\nD");
  });
});

describe("callVisionModel", () => {
  const bytes = new Uint8Array([1, 2, 3]);

  it("sends the picture with the output limit and returns the cost", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        choices: [{ message: { content: "{}" } }],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, cost: 0.002 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { usage } = await callVisionModel({ bytes, contentType: "image/png" }, "key");
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.max_tokens).toBe(PICTURE_CONFIG.maxOutputTokens);
    expect(body.messages[1].content[1].image_url.url).toBe("data:image/png;base64,AQID");
    expect(usage).toMatchObject({ tokens: 15, costUsd: 0.002, costIsEstimate: false });
  });

  it("estimates the cost when OpenRouter sends none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          choices: [{ message: { content: "{}" } }],
          usage: { prompt_tokens: 1_000_000, completion_tokens: 0 },
        }),
      ),
    );
    const { usage } = await callVisionModel({ bytes, contentType: "image/png" }, "key");
    expect(usage.costIsEstimate).toBe(true);
    expect(usage.costUsd).toBeCloseTo(0.4);
  });

  it("refuses a large picture or a wrong type before any call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      callVisionModel({ bytes: new Uint8Array(PICTURE_CONFIG.maxImageBytes + 1), contentType: "image/png" }, "k"),
    ).rejects.toThrow("too large");
    await expect(callVisionModel({ bytes, contentType: "image/bmp" }, "k")).rejects.toThrow("not allowed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
