/**
 * Installs a day from one search query: a model, not a measurement. Only an app's owner
 * sees real numbers (Play Console search terms, App Store Connect sources); market tools
 * estimate the same way:
 *
 *   installs a day ≈ searches a day × tap share at the position × rating factor × install share
 *
 * Every number lives in EstimateSettings, which the operator edits in Settings. The values
 * below are only starting points, to be calibrated with an app's own console data.
 */

export type Store = "app-store" | "google-play";

export type CountryVolume = {
  /** ISO 3166 alpha-2, lower case; "*" for every country without its own row. */
  country: string;
  /** App Store searches a day for a query at popularity 100 in this country. */
  searchesAt100: number;
  /** Google Play searches as a multiple of App Store searches (Android's share of phones). */
  playMultiple: number;
};

export type RatingPoint = { rating: number; factor: number };

export type EstimateSettings = {
  /** Searches a day at popularity 5, the lowest score: the bottom of the log scale. */
  searchesAt5: number;
  countries: CountryVolume[];
  /** Percent of searchers who tap the app at positions 1 to 10. */
  tapShare: number[];
  /** Percent for each position after 10, up to 30. */
  tapShareAfter10: number;
  /** Percent of those who tap and then install, per store. */
  installShare: Record<Store, number>;
  /** Stars to a factor on taps, linear between the points; outside them the nearest point. */
  ratingFactors: RatingPoint[];
  /** Factor for an app with no rating shown (too few ratings). */
  unratedFactor: number;
  /** The range shown around an estimate: ÷ and × this. */
  uncertainty: number;
};

export const DEFAULT_ESTIMATE: EstimateSettings = {
  searchesAt5: 1,
  countries: [
    { country: "*", searchesAt100: 20_000, playMultiple: 1.5 },
    { country: "us", searchesAt100: 150_000, playMultiple: 0.8 },
    { country: "gb", searchesAt100: 30_000, playMultiple: 1 },
    { country: "de", searchesAt100: 40_000, playMultiple: 1.6 },
    { country: "pl", searchesAt100: 10_000, playMultiple: 3.5 },
  ],
  tapShare: [30, 16, 10, 7, 5, 4, 3, 2.5, 2, 1.5],
  tapShareAfter10: 0.5,
  installShare: { "app-store": 40, "google-play": 30 },
  ratingFactors: [
    { rating: 1, factor: 0.2 },
    { rating: 3, factor: 0.5 },
    { rating: 4, factor: 0.8 },
    { rating: 4.5, factor: 1 },
    { rating: 4.8, factor: 1.15 },
    { rating: 5, factor: 1.2 },
  ],
  unratedFactor: 0.8,
  uncertainty: 2,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const finite = (n: unknown, fallback: number) => (typeof n === "number" && Number.isFinite(n) ? n : fallback);

/** Settings as stored, made whole and safe: missing or broken values take the defaults. */
export function normaliseEstimate(raw: unknown): EstimateSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<EstimateSettings>;
  const d = DEFAULT_ESTIMATE;
  const countries = Array.isArray(r.countries)
    ? r.countries
        .filter((c) => c && typeof c.country === "string" && /^(\*|[a-z]{2})$/.test(c.country.trim().toLowerCase()))
        .map((c) => ({
          country: c.country.trim().toLowerCase(),
          searchesAt100: clamp(finite(c.searchesAt100, 0), 1, 1e9),
          playMultiple: clamp(finite(c.playMultiple, 1), 0, 100),
        }))
    : d.countries;
  const tap = Array.isArray(r.tapShare) ? r.tapShare.slice(0, 10).map((t, i) => clamp(finite(t, d.tapShare[i]), 0, 100)) : d.tapShare;
  const points = Array.isArray(r.ratingFactors)
    ? r.ratingFactors
        .filter((p) => p && Number.isFinite(p.rating) && Number.isFinite(p.factor))
        .map((p) => ({ rating: clamp(p.rating, 0, 5), factor: clamp(p.factor, 0, 10) }))
        .sort((a, b) => a.rating - b.rating)
    : d.ratingFactors;
  return {
    searchesAt5: clamp(finite(r.searchesAt5, d.searchesAt5), 0.01, 1e6),
    countries: countries.some((c) => c.country === "*") ? countries : [d.countries[0], ...countries],
    tapShare: tap.length === 10 ? tap : [...tap, ...d.tapShare.slice(tap.length)],
    tapShareAfter10: clamp(finite(r.tapShareAfter10, d.tapShareAfter10), 0, 100),
    installShare: {
      "app-store": clamp(finite(r.installShare?.["app-store"], d.installShare["app-store"]), 0, 100),
      "google-play": clamp(finite(r.installShare?.["google-play"], d.installShare["google-play"]), 0, 100),
    },
    ratingFactors: points.length ? points : d.ratingFactors,
    unratedFactor: clamp(finite(r.unratedFactor, d.unratedFactor), 0, 10),
    uncertainty: clamp(finite(r.uncertainty, d.uncertainty), 1, 100),
  };
}

function volume(s: EstimateSettings, country: string): CountryVolume {
  return s.countries.find((c) => c.country === country) ?? s.countries.find((c) => c.country === "*") ?? DEFAULT_ESTIMATE.countries[0];
}

/** Searches a day for a popularity score: log scale from popularity 5 to 100. */
export function searchesPerDay(popularity: number, country: string, store: Store, s: EstimateSettings): number {
  const v = volume(s, country);
  const top = Math.max(v.searchesAt100, s.searchesAt5);
  const t = (clamp(popularity, 5, 100) - 5) / 95;
  const appStore = s.searchesAt5 * (top / s.searchesAt5) ** t;
  return store === "google-play" ? appStore * v.playMultiple : appStore;
}

/** Percent of searchers who tap the app at a position (1 is the top); 0 past 30. */
export function tapShare(position: number, s: EstimateSettings): number {
  if (position < 1) return 0;
  if (position <= 10) return s.tapShare[position - 1] ?? 0;
  return position <= 30 ? s.tapShareAfter10 : 0;
}

/** The factor stars put on taps. */
export function ratingFactor(rating: number | null, s: EstimateSettings): number {
  if (rating === null || !Number.isFinite(rating) || rating <= 0) return s.unratedFactor;
  const p = s.ratingFactors;
  if (rating <= p[0].rating) return p[0].factor;
  for (let i = 1; i < p.length; i++) {
    if (rating <= p[i].rating) {
      const a = p[i - 1];
      const b = p[i];
      return a.factor + ((rating - a.rating) / (b.rating - a.rating || 1)) * (b.factor - a.factor);
    }
  }
  return p[p.length - 1].factor;
}

/** Visits: searchers who open the app's page from the search; installs: those who then install. Per day. */
export type Estimate = { visits: number; installs: number; low: number; high: number; searches: number; tap: number; factor: number; install: number };

/** Installs a day for an app at a position of one query; null without a popularity score. */
export function estimateInstalls(
  input: { popularity: number | null; position: number; rating: number | null; country: string; store: Store },
  s: EstimateSettings
): Estimate | null {
  if (input.popularity === null) return null;
  const searches = searchesPerDay(input.popularity, input.country, input.store, s);
  const tap = tapShare(input.position, s);
  const factor = ratingFactor(input.rating, s);
  const install = s.installShare[input.store];
  const visits = (searches * tap * factor) / 100;
  const installs = (visits * install) / 100;
  return { visits, installs, low: installs / s.uncertainty, high: installs * s.uncertainty, searches, tap, factor, install };
}

/** A count for an estimate: two significant digits, "<1" below one. */
export function roughCount(n: number): string {
  if (n < 1) return "<1";
  const digits = Math.max(0, Math.floor(Math.log10(n)) - 1);
  const rounded = Math.round(n / 10 ** digits) * 10 ** digits;
  return rounded.toLocaleString("en");
}

export const DAYS_IN_MONTH = 30;

/** A sum of estimates, as one shows it: visits and installs a day, with the range of the installs. */
export type Traffic = { visits: number; installs: number; queries: number };

export function addTraffic(a: Traffic, e: Estimate): Traffic {
  return { visits: a.visits + e.visits, installs: a.installs + e.installs, queries: a.queries + 1 };
}

export const NO_TRAFFIC: Traffic = { visits: 0, installs: 0, queries: 0 };

/** How an estimate was made, for its tooltip. */
export function explain(e: Estimate): string {
  return `Model, a day: ≈${roughCount(e.searches)} searches × ${e.tap}% tap at this position × ${e.factor.toFixed(2)} for its rating = ≈${roughCount(e.visits)} visits; × ${e.install}% install = ≈${roughCount(e.installs)} installs (range ${roughCount(e.low)}–${roughCount(e.high)}).`;
}
