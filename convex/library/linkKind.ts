export const BlockedPlatform = {
  TikTok: "tiktok",
  Instagram: "instagram",
  Facebook: "facebook",
  LinkedIn: "linkedin",
} as const;

export type BlockedPlatform =
  (typeof BlockedPlatform)[keyof typeof BlockedPlatform];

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
    const match = BLOCKED_PLATFORM_DOMAINS[platform].some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    if (match) return platform;
  }
  return null;
}
