/**
 * Query parameters that only track the visitor.
 * They do not change the page, so the duplicate check ignores them.
 */
const TRACKING_PARAMETERS = new Set([
  "fbclid",
  "gclid",
  "gclsrc",
  "dclid",
  "msclkid",
  "yclid",
  "twclid",
  "igshid",
  "mc_cid",
  "mc_eid",
  "_hsenc",
  "_hsmi",
  "mkt_tok",
  "ref_src",
  "ref_url",
  "si",
  "spm",
  "vero_id",
  "wickedid",
  "oly_enc_id",
  "oly_anon_id",
  "rb_clickid",
  "s_cid",
]);

const TRACKING_PREFIXES = ["utm_", "pk_", "mtm_"];

function isTrackingParameter(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    TRACKING_PARAMETERS.has(lower) ||
    TRACKING_PREFIXES.some((prefix) => lower.startsWith(prefix))
  );
}

/**
 * Makes the clean form of a web link. Two links to the same page give the same clean link.
 *
 * - Removes tracking parameters, such as `utm_source` and `fbclid`.
 * - Removes the fragment (`#...`) and the default port.
 * - Sorts the other query parameters.
 * - Removes a trailing slash from the path, except for the root path.
 *
 * Returns null when the text is not an http or https link.
 */
export function cleanUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  url.hash = "";
  url.username = "";
  url.password = "";

  const kept = [...url.searchParams.entries()]
    .filter(([name]) => !isTrackingParameter(name))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  url.search = new URLSearchParams(kept).toString();

  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }

  return url.toString();
}
