import type { AppSnapshot, Review } from "@/lib/app-store/competitors";

/**
 * Reads an app straight from Apple's public lookup and review feed, for an app
 * nobody follows yet. Nothing is stored: the collector does that once it is followed.
 */

type LookupApp = {
  trackId?: number;
  trackName?: string;
  sellerName?: string;
  artworkUrl100?: string;
  trackViewUrl?: string;
  formattedPrice?: string;
  version?: string;
  currentVersionReleaseDate?: string;
  releaseNotes?: string;
  averageUserRating?: number;
  userRatingCount?: number;
  screenshotUrls?: string[];
  ipadScreenshotUrls?: string[];
};

export type LiveApp = AppSnapshot & { releaseNotes: string | null };

export async function lookupLive(appId: string, country: string, fetchImpl: typeof fetch = fetch, today = new Date()): Promise<LiveApp | null> {
  const url = new URL("https://itunes.apple.com/lookup");
  url.search = new URLSearchParams({ id: appId, country, entity: "software" }).toString();
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`App Store lookup answered ${response.status}`);
  const app = ((await response.json()) as { results?: LookupApp[] }).results?.find((a) => String(a.trackId) === appId);
  if (!app) return null;
  return {
    name: app.trackName ?? `App ${appId}`,
    seller: app.sellerName ?? null,
    iconUrl: app.artworkUrl100 ?? null,
    url: app.trackViewUrl ?? null,
    price: app.formattedPrice ?? null,
    version: app.version ?? null,
    versionDate: app.currentVersionReleaseDate ? new Date(app.currentVersionReleaseDate) : null,
    rating: app.averageUserRating ?? null,
    ratingCount: app.userRatingCount ?? null,
    screenshots: [...(app.screenshotUrls ?? []), ...(app.ipadScreenshotUrls ?? [])],
    observedOn: today.toISOString().slice(0, 10),
    releaseNotes: app.releaseNotes ?? null,
  };
}

/** The countries, of the ones given, whose store sells the app. */
export async function soldIn(appId: string, countries: string[], fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const found = await Promise.all(countries.map((c) => lookupLive(appId, c, fetchImpl).then((a) => (a ? c : null), () => null)));
  return found.filter((c): c is string => c !== null);
}

type FeedEntry = {
  id?: { label?: string };
  "im:rating"?: { label?: string };
  "im:version"?: { label?: string };
  title?: { label?: string };
  content?: { label?: string };
  updated?: { label?: string };
};

/** The newest reviews, at most 50 (the feed's first page). Reviewers' names are never read. */
export async function reviewsLive(appId: string, country: string, fetchImpl: typeof fetch = fetch): Promise<Review[]> {
  const url = new URL(`https://itunes.apple.com/${country}/rss/customerreviews/page=1/id=${appId}/sortby=mostrecent/json`);
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`App Store reviews answered ${response.status}`);
  const entry = ((await response.json()) as { feed?: { entry?: FeedEntry | FeedEntry[] } }).feed?.entry;
  const entries = Array.isArray(entry) ? entry : entry ? [entry] : [];
  return entries.flatMap((e) => {
    const rating = Number(e["im:rating"]?.label);
    const id = e.id?.label;
    if (!id || !(rating >= 1 && rating <= 5)) return [];
    return [{
      id,
      rating,
      title: e.title?.label ?? null,
      body: e.content?.label ?? null,
      version: e["im:version"]?.label ?? null,
      publishedAt: new Date(e.updated?.label ?? 0),
    }];
  });
}
