/**
 * Our own app's store funnel from the consoles' daily figures (collector tables parallax.console_*).
 * Pure: the page reads the rows, these functions sum them and compute the rates when you look.
 */

export type ConsoleStore = "app-store" | "google-play";
export type ConsoleMetric =
  | "impressions"
  | "page_views"
  | "downloads"
  | "redownloads"
  | "installs"
  | "uninstalls"
  | "listing_visitors"
  | "listing_acquisitions";

export type ConsoleRow = { day: string; country: string; source: string; metric: ConsoleMetric; value: number };
export type Totals = Record<ConsoleMetric, number>;

/** The funnel's steps per store, top to bottom: what is shown and what each rate divides. */
export const STEPS: Record<ConsoleStore, ConsoleMetric[]> = {
  "app-store": ["impressions", "page_views", "downloads"],
  "google-play": ["listing_visitors", "listing_acquisitions", "installs"],
};

/** The days the funnel covers: `days` days up to the newest day with figures, and the same span before. */
export function periods(lastDay: string, days = 28): { current: [string, string]; previous: [string, string] } {
  const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  return { current: [shift(lastDay, -(days - 1)), lastDay], previous: [shift(lastDay, -(2 * days - 1)), shift(lastDay, -days)] };
}

const zero = (): Totals => ({ impressions: 0, page_views: 0, downloads: 0, redownloads: 0, installs: 0, uninstalls: 0, listing_visitors: 0, listing_acquisitions: 0 });

/** Sums of each metric over rows that pass `keep`. */
export function totals(rows: ConsoleRow[], keep: (r: ConsoleRow) => boolean = () => true): Totals {
  const t = zero();
  for (const r of rows) if (keep(r)) t[r.metric] += r.value;
  return t;
}

/** A share in percent, or null when the base is zero (shown as a dash, never as 0 %). */
export function rate(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/**
 * The rates of a store's funnel. App Store: page views and downloads per 100 impressions (a download
 * can come straight from a search result, without a page view, so downloads per page view can pass
 * 100 % and are not shown). Google Play: acquisitions per 100 store listing visitors.
 */
export function rates(store: ConsoleStore, t: Totals): { label: string; value: number | null; title: string }[] {
  if (store === "app-store") {
    return [
      { label: "Page view rate", value: rate(t.page_views, t.impressions), title: "Product page views per 100 impressions" },
      { label: "Conversion", value: rate(t.downloads, t.impressions), title: "First-time downloads per 100 impressions" },
    ];
  }
  return [
    { label: "Listing conversion", value: rate(t.listing_acquisitions, t.listing_visitors), title: "Store listing acquisitions per 100 store listing visitors" },
    { label: "Uninstalls per install", value: rate(t.uninstalls, t.installs), title: "Uninstalls per 100 installs in the same days" },
  ];
}

/** One line per key (country or source), the funnel's steps summed, biggest first by its first step, then by name. */
export function breakdown(rows: ConsoleRow[], key: "country" | "source", steps: ConsoleMetric[]): { key: string; totals: Totals }[] {
  const by = new Map<string, Totals>();
  for (const r of rows) {
    const k = r[key] || "";
    const t = by.get(k) ?? zero();
    t[r.metric] += r.value;
    by.set(k, t);
  }
  return [...by.entries()]
    .map(([k, t]) => ({ key: k, totals: t }))
    .filter((l) => steps.some((m) => l.totals[m] > 0))
    .sort((a, b) => steps.map((m) => b.totals[m] - a.totals[m]).find((d) => d !== 0) ?? a.key.localeCompare(b.key));
}

/** Change in percent from the previous period, or null without a base. */
export function change(now: number, before: number): number | null {
  return before > 0 ? ((now - before) / before) * 100 : null;
}

/** Apple's source types as the collector stores them, in words. */
export const SOURCE_LABEL: Record<string, string> = {
  search: "App Store search",
  browse: "App Store browse",
  "app-referrer": "App referrer",
  "web-referrer": "Web referrer",
  unavailable: "Unavailable",
};
