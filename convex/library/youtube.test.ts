import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildTranscriptText,
  fetchYoutubeTranscript,
  formatTime,
  parseCaptionXml,
  parseChapters,
  pickTrack,
  stripTimeMarkers,
  youtubeLinkAtTime,
} from "./youtube";

afterEach(() => {
  vi.unstubAllGlobals();
});

const XML = `<?xml version="1.0" encoding="utf-8" ?><timedtext format="3"><body>
<p t="1200" d="2160">All right, so here we are,
in front of the elephants</p>
<p t="5318" d="2656">that&#39;s <s>cool</s> &amp; fun</p>
<p t="9000" d="100">  </p>
</body></timedtext>`;

describe("parseCaptionXml", () => {
  it("reads cues, joins lines, strips tags, and decodes entities", () => {
    expect(parseCaptionXml(XML)).toEqual([
      { startSeconds: 1.2, text: "All right, so here we are, in front of the elephants" },
      { startSeconds: 5.318, text: "that's cool & fun" },
    ]);
  });
});

describe("parseChapters", () => {
  it("reads chapter lines that start at 0:00", () => {
    const description = "Intro text\n0:00 Start\n1:30 - Middle\n1:02:03 End";
    expect(parseChapters(description)).toEqual([
      { startSeconds: 0, title: "Start" },
      { startSeconds: 90, title: "Middle" },
      { startSeconds: 3723, title: "End" },
    ]);
  });

  it("returns no chapters when the first is not at 0:00 or fewer than three", () => {
    expect(parseChapters("0:10 A\n1:00 B\n2:00 C")).toEqual([]);
    expect(parseChapters("0:00 A\n1:00 B")).toEqual([]);
  });
});

describe("buildTranscriptText", () => {
  it("puts a time marker on each paragraph and no heading in a short video", () => {
    const text = buildTranscriptText(
      [
        { startSeconds: 0, text: "one" },
        { startSeconds: 4, text: "two" },
      ],
      []
    );
    expect(text).toBe("[0:00] one two");
  });

  it("makes one Section for each chapter", () => {
    const text = buildTranscriptText(
      [
        { startSeconds: 0, text: "a" },
        { startSeconds: 70, text: "b" },
        { startSeconds: 130, text: "c" },
      ],
      [
        { startSeconds: 0, title: "One" },
        { startSeconds: 60, title: "Two" },
        { startSeconds: 120, title: "Three" },
      ]
    );
    expect(text).toBe(
      "## One (0:00)\n\n[0:00] a\n\n## Two (1:00)\n\n[1:10] b\n\n## Three (2:00)\n\n[2:10] c"
    );
  });

  it("makes five minute Sections in a long video with no chapters", () => {
    const text = buildTranscriptText(
      [
        { startSeconds: 0, text: "a" },
        { startSeconds: 400, text: "b" },
        { startSeconds: 700, text: "c" },
      ],
      []
    );
    expect(text).toBe(
      "## 0:00-5:00\n\n[0:00] a\n\n## 5:00-10:00\n\n[6:40] b\n\n## 10:00-15:00\n\n[11:40] c"
    );
  });
});

describe("time markers", () => {
  it("takes the first marker as the start time and removes all markers", () => {
    expect(stripTimeMarkers("[1:05] first\n\n[1:40] second")).toEqual({
      text: "first\n\nsecond",
      startSeconds: 65,
    });
    expect(stripTimeMarkers("[1:02:03] long")).toMatchObject({ startSeconds: 3723 });
  });

  it("returns no start time for text with no marker", () => {
    expect(stripTimeMarkers("plain [Music] text")).toEqual({
      text: "plain [Music] text",
      startSeconds: undefined,
    });
  });

  it("formats times and links", () => {
    expect(formatTime(65.9)).toBe("1:05");
    expect(formatTime(3723)).toBe("1:02:03");
    expect(youtubeLinkAtTime("abcdefghijk", 65.9)).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk&t=65s"
    );
  });
});

describe("pickTrack", () => {
  it("prefers a written English track over automatic and other languages", () => {
    const tracks = [
      { baseUrl: "a", languageCode: "en", kind: "asr" },
      { baseUrl: "b", languageCode: "es" },
      { baseUrl: "c", languageCode: "en" },
    ];
    expect(pickTrack(tracks)?.baseUrl).toBe("c");
    expect(pickTrack([])).toBeNull();
  });
});

function stubFetch(player: object, captions = XML) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
    url.includes("/player")
      ? new Response(JSON.stringify(player))
      : new Response(captions)
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("fetchYoutubeTranscript", () => {
  it("gets the title and the transcript", async () => {
    const fetchMock = stubFetch({
      playabilityStatus: { status: "OK" },
      videoDetails: { title: "Me at the zoo", shortDescription: "" },
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [{ baseUrl: "https://example.com/c", languageCode: "en" }],
        },
      },
    });
    const result = await fetchYoutubeTranscript("jNQXAC9IVRw");
    expect(result.title).toBe("Me at the zoo");
    expect(result.text).toContain("[0:01] All right");
    expect(fetchMock.mock.calls.every(([, init]) => init?.signal)).toBe(true);
  });

  it("fails with a clear cause when the video has no transcript", async () => {
    stubFetch({
      playabilityStatus: { status: "OK" },
      videoDetails: { title: "No captions" },
    });
    await expect(fetchYoutubeTranscript("jNQXAC9IVRw")).rejects.toThrow(
      "The video has no transcript."
    );
  });

  it("fails with the reason of YouTube when the video is not playable", async () => {
    stubFetch({
      playabilityStatus: { status: "LOGIN_REQUIRED", reason: "Private video" },
    });
    await expect(fetchYoutubeTranscript("jNQXAC9IVRw")).rejects.toThrow(
      "Private video"
    );
  });

  it("fails when the answer is larger than the limit", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("x", { headers: { "content-length": String(10 * 1024 * 1024) } })
      )
    );
    await expect(fetchYoutubeTranscript("jNQXAC9IVRw")).rejects.toThrow("too large");
  });
});
