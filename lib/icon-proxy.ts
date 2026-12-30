/**
 * Store icons served from Parallax: the browser asks /api/icons once per icon and keeps
 * it for a year, instead of fetching Apple's or Google's CDN on every page.
 */

/** The CDNs store icons come from; nothing else is fetched. */
const ICON_HOSTS = ["mzstatic.com", "play-lh.googleusercontent.com"];

export function allowedIcon(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  return ICON_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ? url : null;
}

/** The address an icon is shown from: through Parallax when the host is a store CDN, else as it is. */
export function iconSrc(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return allowedIcon(raw) ? `/api/icons?u=${encodeURIComponent(raw)}` : raw;
}
