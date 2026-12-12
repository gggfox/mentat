import { DocumentKind } from "./document";

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const YOUTUBE_PATH_PREFIXES = ["/shorts/", "/embed/", "/live/", "/v/"];

export const BlockedPlatform = {
  TikTok: "tiktok",
  Instagram: "instagram",
  Facebook: "facebook",
  LinkedIn: "linkedin",
} as const;

export type BlockedPlatform = (typeof BlockedPlatform)[keyof typeof BlockedPlatform];

export const BLOCKED_PLATFORM_LABEL: Record<BlockedPlatform, string> = {
  [BlockedPlatform.TikTok]: "TikTok",
  [BlockedPlatform.Instagram]: "Instagram",
  [BlockedPlatform.Facebook]: "Facebook",
  [BlockedPlatform.LinkedIn]: "LinkedIn",
};

const BLOCKED_PLATFORM_DOMAINS: Record<BlockedPlatform, readonly string[]> = {
  [BlockedPlatform.TikTok]: ["tiktok.com"],
  [BlockedPlatform.Instagram]: ["instagram.com", "instagr.am"],
  [BlockedPlatform.Facebook]: ["facebook.com", "fb.com", "fb.watch", "fb.me"],
  [BlockedPlatform.LinkedIn]: ["linkedin.com", "lnkd.in"],
};

/**
 * Finds the platform of a link when the platform blocks server access.
 * It returns null for any other link.
 */
export function blockedPlatform(link: string): BlockedPlatform | null {
  let host: string;
  try {
    const url = new URL(link.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    host = url.hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const platform of Object.values(BlockedPlatform)) {
    const match = BLOCKED_PLATFORM_DOMAINS[platform].some((domain) => host === domain || host.endsWith(`.${domain}`));
    if (match) return platform;
  }
  return null;
}

const AUDIO_EXTENSIONS = [".mp3", ".m4a"];
const PODCAST_DOMAINS = [
  "podcasts.apple.com",
  "anchor.fm",
  "podcasters.spotify.com",
  "soundcloud.com",
  "buzzsprout.com",
  "podbean.com",
  "simplecast.com",
  "omny.fm",
];

export function isAudioLink(link: string): boolean {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();
  if (AUDIO_EXTENSIONS.some((extension) => path.endsWith(extension))) return true;
  return PODCAST_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function isMediaLink(link: string): boolean {
  const platform = blockedPlatform(link);
  if (platform) return platform !== BlockedPlatform.LinkedIn;
  return isAudioLink(link);
}

export function usesMediaJob(kind: DocumentKind, link: string): boolean {
  return (kind === DocumentKind.BlockedLink || kind === DocumentKind.Audio) && isMediaLink(link);
}

export function parseYoutubeLink(link: string): { videoId: string } | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();

  let candidate: string | null = null;
  if (host === "youtu.be" || host === "www.youtu.be") {
    candidate = url.pathname.split("/")[1] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === "/watch") {
      candidate = url.searchParams.get("v");
    } else {
      const prefix = YOUTUBE_PATH_PREFIXES.find((p) => url.pathname.startsWith(p));
      if (prefix) candidate = url.pathname.slice(prefix.length).split("/")[0];
    }
  }
  return candidate && YOUTUBE_ID.test(candidate) ? { videoId: candidate } : null;
}

export function youtubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function detectLinkKind(link: string): DocumentKind {
  if (parseYoutubeLink(link)) return DocumentKind.YouTube;
  if (blockedPlatform(link)) return DocumentKind.BlockedLink;
  if (isAudioLink(link)) return DocumentKind.Audio;
  return DocumentKind.WebPage;
}
