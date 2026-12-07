import { youtubeWatchUrl } from "./linkKind";

export const YOUTUBE_CONFIG = {
  fetchTimeoutMs: 20_000,
  maxPlayerBytes: 2 * 1024 * 1024,
  maxCaptionBytes: 5 * 1024 * 1024,
  longVideoSeconds: 10 * 60,
  rangeSeconds: 5 * 60,
  paragraphChars: 500,
  minChapters: 3,
  maxTitleLength: 500,
} as const;

const PLAYER_URL = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false";
const CLIENT_VERSION = "20.10.38";
const USER_AGENT = `com.google.android.youtube/${CLIENT_VERSION} (Linux; U; Android 14) gzip`;
const PREFERRED_LANGUAGE = "en";

export type Cue = { startSeconds: number; text: string };
export type Chapter = { startSeconds: number; title: string };

export type YoutubeTranscript = {
  title: string;
  text: string;
};

type CaptionTrack = { baseUrl: string; languageCode: string; kind?: string };

type PlayerResponse = {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { title?: string; shortDescription?: string };
  captions?: {
    playerCaptionsTracklistRenderer?: { captionTracks?: CaptionTrack[] };
  };
};

export async function fetchYoutubeTranscript(
  videoId: string
): Promise<YoutubeTranscript> {
  const player = JSON.parse(
    await fetchLimited(
      PLAYER_URL,
      YOUTUBE_CONFIG.maxPlayerBytes,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": USER_AGENT },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "ANDROID",
              clientVersion: CLIENT_VERSION,
              androidSdkVersion: 34,
              hl: PREFERRED_LANGUAGE,
            },
          },
          videoId,
        }),
      }
    )
  ) as PlayerResponse;

  const status = player.playabilityStatus?.status;
  if (status && status !== "OK") {
    const reason = player.playabilityStatus?.reason;
    throw new Error(`YouTube does not give this video. ${reason ?? status}`);
  }
  const track = pickTrack(
    player.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
  );
  if (!track) throw new Error("The video has no transcript.");

  const xml = await fetchLimited(
    track.baseUrl,
    YOUTUBE_CONFIG.maxCaptionBytes,
    { headers: { "User-Agent": USER_AGENT } }
  );
  const cues = parseCaptionXml(xml);
  if (cues.length === 0) throw new Error("The video has no transcript.");

  const title = (player.videoDetails?.title ?? "").trim() || youtubeWatchUrl(videoId);
  const chapters = parseChapters(player.videoDetails?.shortDescription ?? "");
  return {
    title: title.slice(0, YOUTUBE_CONFIG.maxTitleLength),
    text: buildTranscriptText(cues, chapters),
  };
}

async function fetchLimited(
  url: string,
  maxBytes: number,
  init: RequestInit
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(YOUTUBE_CONFIG.fetchTimeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(
        `YouTube did not answer in ${YOUTUBE_CONFIG.fetchTimeoutMs / 1000} seconds.`
      );
    }
    const cause = error instanceof Error ? error.message : String(error);
    throw new Error(`The app could not connect to YouTube: ${cause}`);
  }
  if (!response.ok) {
    throw new Error(`YouTube sent HTTP status ${response.status}.`);
  }
  const length = Number(response.headers.get("content-length") ?? 0);
  if (length > maxBytes) throw new Error("The YouTube answer is too large.");

  const reader = response.body?.getReader();
  if (!reader) return await response.text();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("The YouTube answer is too large.");
    }
    parts.push(value);
  }
  const decoder = new TextDecoder();
  return (
    parts.map((part) => decoder.decode(part, { stream: true })).join("") +
    decoder.decode()
  );
}

export function pickTrack(tracks: CaptionTrack[]): CaptionTrack | null {
  const usable = tracks.filter((track) => track.baseUrl);
  const rank = (track: CaptionTrack) =>
    (track.kind === "asr" ? 2 : 0) +
    (track.languageCode?.startsWith(PREFERRED_LANGUAGE) ? 0 : 1);
  return [...usable].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-z]+);/g, (whole, body: string) => {
    if (body.startsWith("#")) {
      const code =
        body[1] === "x" || body[1] === "X"
          ? parseInt(body.slice(2), 16)
          : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return ENTITIES[body] ?? whole;
  });
}

/** Reads the `<p t="ms">` cues of a YouTube caption file. */
export function parseCaptionXml(xml: string): Cue[] {
  const cues: Cue[] = [];
  for (const match of xml.matchAll(/<p\s[^>]*?\bt="(\d+)"[^>]*>([\s\S]*?)<\/p>/g)) {
    const text = decodeEntities(match[2].replace(/<[^>]*>/g, ""))
      .replace(/\s+/g, " ")
      .trim();
    if (text) cues.push({ startSeconds: Number(match[1]) / 1000, text });
  }
  return cues;
}

const CHAPTER_LINE = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s+[-–—:]?\s*(.+?)\s*$/;

/** YouTube needs a first chapter at 0:00 and at least three chapters: https://support.google.com/youtube/answer/9884579 */
export function parseChapters(description: string): Chapter[] {
  const chapters: Chapter[] = [];
  for (const line of description.split("\n")) {
    const match = CHAPTER_LINE.exec(line);
    if (!match) continue;
    const startSeconds =
      Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
    const last = chapters[chapters.length - 1];
    if (last && startSeconds <= last.startSeconds) break;
    chapters.push({ startSeconds, title: match[4].slice(0, 200) });
  }
  const valid =
    chapters.length >= YOUTUBE_CONFIG.minChapters && chapters[0].startSeconds === 0;
  return valid ? chapters : [];
}

export function formatTime(totalSeconds: number): string {
  const seconds = Math.floor(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

type TimeSection = { heading: string; startSeconds: number; endSeconds: number };

function planSections(lastCueSeconds: number, chapters: Chapter[]): TimeSection[] {
  if (chapters.length > 0) {
    return chapters.map((chapter, i) => ({
      heading: `${chapter.title} (${formatTime(chapter.startSeconds)})`,
      startSeconds: chapter.startSeconds,
      endSeconds: chapters[i + 1]?.startSeconds ?? Infinity,
    }));
  }
  if (lastCueSeconds < YOUTUBE_CONFIG.longVideoSeconds) return [];
  const sections: TimeSection[] = [];
  const range = YOUTUBE_CONFIG.rangeSeconds;
  for (let start = 0; start <= lastCueSeconds; start += range) {
    sections.push({
      heading: `${formatTime(start)}-${formatTime(start + range)}`,
      startSeconds: start,
      endSeconds: start + range,
    });
  }
  return sections;
}

export function buildTranscriptText(cues: Cue[], chapters: Chapter[]): string {
  const sections = planSections(cues[cues.length - 1].startSeconds, chapters);
  if (sections.length === 0) return paragraphs(cues).join("\n\n");

  const blocks: string[] = [];
  for (const section of sections) {
    const inSection = cues.filter(
      (cue) =>
        cue.startSeconds >= section.startSeconds &&
        cue.startSeconds < section.endSeconds
    );
    if (inSection.length === 0) continue;
    blocks.push(`## ${section.heading}`, ...paragraphs(inSection));
  }
  return blocks.join("\n\n");
}

function paragraphs(cues: Cue[]): string[] {
  const result: string[] = [];
  let start = 0;
  let words: string[] = [];
  let length = 0;
  const close = () => {
    if (words.length > 0) {
      result.push(`[${formatTime(start)}] ${words.join(" ")}`);
    }
    words = [];
    length = 0;
  };
  for (const cue of cues) {
    if (words.length === 0) start = cue.startSeconds;
    words.push(cue.text);
    length += cue.text.length + 1;
    if (length >= YOUTUBE_CONFIG.paragraphChars) close();
  }
  close();
  return result;
}

const TIME_MARKER = /^\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\] ?/;

export function stripTimeMarkers(chunkText: string): {
  text: string;
  startSeconds: number | undefined;
} {
  let startSeconds: number | undefined;
  const text = chunkText
    .split("\n\n")
    .map((paragraph) => {
      const match = TIME_MARKER.exec(paragraph);
      if (!match) return paragraph;
      startSeconds ??=
        Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      return paragraph.slice(match[0].length);
    })
    .join("\n\n");
  return { text, startSeconds };
}

export function youtubeLinkAtTime(videoId: string, startSeconds: number): string {
  return `${youtubeWatchUrl(videoId)}&t=${Math.floor(startSeconds)}s`;
}
