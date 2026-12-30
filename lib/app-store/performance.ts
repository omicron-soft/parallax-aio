import type { PrismaClient } from "@prisma/client";
import { SOURCE } from "./queries";

/**
 * How visible one app is across the project's queries: rank bands per day,
 * a query × date grid, a query × country grid, and the biggest moves.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

export const BANDS = ["1", "2–3", "4–10", "11–50", "51+", "Not ranked"] as const;
export type Band = (typeof BANDS)[number];

export function band(position: number | null): Band {
  if (position === null) return "Not ranked";
  if (position === 1) return "1";
  if (position <= 3) return "2–3";
  if (position <= 10) return "4–10";
  if (position <= 50) return "11–50";
  return "51+";
}

/** 0–100: 100 when the app is first for every query. Weights per band: 1 → 100, 2–3 → 70, 4–10 → 40, 11–50 → 10. */
export function visibility(positions: (number | null)[]): number {
  if (!positions.length) return 0;
  const w = (p: number | null) => (p === null ? 0 : p === 1 ? 100 : p <= 3 ? 70 : p <= 10 ? 40 : p <= 50 ? 10 : 0);
  return Math.round(positions.reduce<number>((a, p) => a + w(p), 0) / positions.length);
}

export type AppOption = { appId: string; name: string; own: boolean };

/** Our app (if set), then the followed competitors in a country, the most rated first, for the picker. */
export async function appOptions(db: Db, subject: string, country: string): Promise<AppOption[]> {
  const result = await rows(
    db,
    `SELECT w.app_id::text AS app_id, w.origin = 'own' AS own,
       coalesce((SELECT name FROM parallax.app_snapshot s WHERE s.source = $2 AND s.country = $3 AND s.app_id = w.app_id ORDER BY observed_on DESC LIMIT 1), w.app_id::text) AS name
     FROM parallax.watched_app w WHERE w.subject = $1 AND w.source = $2 AND w.country = $3 AND w.active
     ORDER BY own DESC,
       (SELECT rating_count FROM parallax.app_snapshot s WHERE s.source = $2 AND s.country = $3 AND s.app_id = w.app_id ORDER BY observed_on DESC LIMIT 1) DESC NULLS LAST, name`,
    subject,
    SOURCE,
    country
  );
  return result.map((r) => ({ appId: String(r.app_id), name: String(r.name), own: Boolean(r.own) }));
}

export type Grid = { columns: string[]; rows: { term: string; cells: (number | null)[] }[] };

/** The app's position per followed query and day in one country. A reading where it is not in the 200 results is null. */
export type Store = "app-store" | "google-play";

/**
 * The tables of a store: its searches (all readings, and the latest per age) and the
 * positions in them, keyed by App Store ID or Google Play package. $2 is the source in
 * the App Store and unused in Google Play, so both read the same parameters.
 */
export function storeTables(store: Store) {
  return store === "app-store"
    ? { searches: "parallax.store_search", ages: "parallax.search_age", positions: "parallax.store_position", key: "app_id::text", source: "AND s.source = $2" }
    : { searches: "parallax.play_search", ages: "parallax.play_search_age", positions: "parallax.play_search_position", key: "package", source: "AND $2::text IS NOT NULL" };
}

export async function dateGrid(db: Db, subject: string, country: string, appId: string, days = 30, store: Store = "app-store"): Promise<Grid> {
  const t = storeTables(store);
  const result = await rows(
    db,
    `SELECT s.term, s.observed_on::text AS day,
       (SELECT min(p.position) FROM ${t.positions} p WHERE p.search_id = s.id AND p.${t.key} = $4::text) AS position
     FROM ${t.searches} s
     WHERE s.subject = $1 ${t.source} AND s.country = $3 AND s.status = 'ok' AND s.observed_on > current_date - $5::int
       AND s.term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)
     ORDER BY s.term, s.observed_on`,
    subject,
    SOURCE,
    country,
    appId,
    days
  );
  const columns = [...new Set(result.map((r) => String(r.day)))].sort();
  const byTerm = new Map<string, Map<string, number | null>>();
  for (const r of result) {
    if (!byTerm.has(String(r.term))) byTerm.set(String(r.term), new Map());
    byTerm.get(String(r.term))!.set(String(r.day), r.position === null ? null : Number(r.position));
  }
  return {
    columns,
    rows: [...byTerm.entries()].map(([term, m]) => ({ term, cells: columns.map((d) => (m.has(d) ? m.get(d)! : null)) })),
  };
}

/** The app's latest position per followed query in every country of the project. */
export async function countryGrid(db: Db, subject: string, countries: string[], appId: string, store: Store = "app-store"): Promise<Grid> {
  const t = storeTables(store);
  const result = await rows(
    db,
    `SELECT s.term, s.country, (SELECT min(p.position) FROM ${t.positions} p WHERE p.search_id = s.id AND p.${t.key} = $3::text) AS position
     FROM ${t.ages} s
     WHERE s.subject = $1 ${t.source} AND s.age = 1 AND s.term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)`,
    subject,
    SOURCE,
    appId
  );
  const byTerm = new Map<string, Map<string, number | null>>();
  for (const r of result) {
    if (!byTerm.has(String(r.term))) byTerm.set(String(r.term), new Map());
    byTerm.get(String(r.term))!.set(String(r.country), r.position === null ? null : Number(r.position));
  }
  return {
    columns: countries,
    rows: [...byTerm.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([term, m]) => ({ term, cells: countries.map((c) => (m.has(c) ? m.get(c)! : undefined) as number | null) })),
  };
}

export type BandSeries = { days: string[]; counts: Record<Band, number[]>; visibility: number[] };

/** How many queries the app holds in each rank band, per day. */
export function bandsOf(grid: Grid): BandSeries {
  const counts = Object.fromEntries(BANDS.map((b) => [b, grid.columns.map(() => 0)])) as Record<Band, number[]>;
  const vis: number[] = [];
  grid.columns.forEach((_, i) => {
    const day = grid.rows.map((r) => r.cells[i]);
    for (const p of day) counts[band(p)][i]++;
    vis.push(visibility(day));
  });
  return { days: grid.columns, counts, visibility: vis };
}

export type Move = { term: string; from: number | null; to: number | null; change: number };

/** The biggest moves between the two latest readings: up or down by 5 or more, or in or out of the 200 results. */
export function moves(grid: Grid, min = 5): Move[] {
  if (grid.columns.length < 2) return [];
  const a = grid.columns.length - 2;
  const b = grid.columns.length - 1;
  return grid.rows
    .map((r) => ({ term: r.term, from: r.cells[a], to: r.cells[b] }))
    .filter((m) => (m.from === null) !== (m.to === null) || (m.from !== null && m.to !== null && Math.abs(m.from - m.to) >= min))
    .map((m) => ({ ...m, change: m.from !== null && m.to !== null ? m.from - m.to : m.to === null ? -999 : 999 }))
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
}

/**
 * Visibility (0–100) of each app across the followed queries of a country, from each
 * query's latest reading: an app missing from a query counts as not ranked there.
 */
export async function visibilityByApp(db: Db, subject: string, country: string, appIds: string[], store: Store = "app-store"): Promise<Map<string, number>> {
  if (!appIds.length) return new Map();
  const t = storeTables(store);
  const result = await rows(
    db,
    `SELECT s.term, p.${t.key} AS app_id, min(p.position) AS position
     FROM ${t.ages} s
     LEFT JOIN ${t.positions} p ON p.search_id = s.id AND p.${t.key} = ANY($4::text[])
     WHERE s.subject = $1 ${t.source} AND s.country = $3 AND s.age = 1
       AND s.term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)
     GROUP BY s.term, p.${t.key}`,
    subject,
    SOURCE,
    country,
    appIds
  );
  const terms = [...new Set(result.map((r) => String(r.term)))];
  const out = new Map<string, number>();
  for (const id of appIds) {
    const positions = terms.map((t) => {
      const hit = result.find((r) => String(r.term) === t && r.app_id !== null && String(r.app_id) === id);
      return hit ? Number(hit.position) : null;
    });
    out.set(id, visibility(positions));
  }
  return out;
}

