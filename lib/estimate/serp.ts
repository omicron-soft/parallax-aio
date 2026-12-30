import type { PrismaClient } from "@prisma/client";
import { addTraffic, estimateInstalls, NO_TRAFFIC, type Estimate, type EstimateSettings, type Store, type Traffic } from "./model";

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

/** Popularity (5–100) of each query in a country, from the App Store autocomplete; Google Play has no own score. */
export async function popularityFor(db: Db, subject: string, country: string): Promise<Map<string, number>> {
  const [ready] = await rows(db, `SELECT to_regclass('parallax.query_metric') IS NOT NULL AS ready`);
  if (!ready?.ready) return new Map();
  const result = await rows(db, `SELECT term, popularity FROM parallax.query_metric WHERE subject = $1 AND country = $2`, subject, country);
  return new Map(result.map((r) => [String(r.term), Number(r.popularity)]));
}

type Row = { term: string; position: number; app: string; rating: number | null };

/** Positions 1–30 in the latest reading of followed queries in a country, optionally of one app only. */
async function latestPositions(db: Db, subject: string, country: string, store: Store, opts: { app?: string; exploratory?: boolean }): Promise<Row[]> {
  const followed = `SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active${opts.exploratory ? "" : " AND importance <> 'exploratory'"}`;
  const result =
    store === "app-store"
      ? await rows(
          db,
          `SELECT s.term, p.position, p.app_id::text AS app, p.rating FROM parallax.search_age s
           JOIN parallax.store_position p ON p.search_id = s.id AND p.position <= 30
           WHERE s.subject = $1 AND s.country = $2 AND s.age = 1 AND s.term IN (${followed})
             AND ($3::text IS NULL OR p.app_id::text = $3)`,
          subject,
          country,
          opts.app ?? null
        )
      : await rows(
          db,
          `SELECT s.term, p.position, p.package AS app, p.rating FROM parallax.play_search_age s
           JOIN parallax.play_search_position p ON p.search_id = s.id
           WHERE s.subject = $1 AND s.country = $2 AND s.age = 1 AND s.term IN (${followed})
             AND ($3::text IS NULL OR p.package = $3)`,
          subject,
          country,
          opts.app ?? null
        );
  return result.map((r) => ({
    term: String(r.term),
    position: Number(r.position),
    app: String(r.app),
    rating: r.rating === null || r.rating === undefined ? null : Number(r.rating),
  }));
}

/** One app's estimate per query in a country, from its latest positions in every followed query. */
export async function appTrafficByTerm(
  db: Db,
  subject: string,
  country: string,
  store: Store,
  app: string,
  settings: EstimateSettings
): Promise<Map<string, Estimate>> {
  const popularity = await popularityFor(db, subject, country);
  const out = new Map<string, Estimate>();
  for (const r of await latestPositions(db, subject, country, store, { app, exploratory: true })) {
    const e = estimateInstalls({ popularity: popularity.get(r.term) ?? null, position: r.position, rating: r.rating, country, store }, settings);
    if (e && !out.has(r.term)) out.set(r.term, e);
  }
  return out;
}

/** The sum of one app's estimates over the queries of a map. */
export function sumTraffic(byTerm: Map<string, Estimate>): Traffic {
  let t = NO_TRAFFIC;
  for (const e of byTerm.values()) t = addTraffic(t, e);
  return t;
}

/**
 * Estimated installs a day per app, summed over the latest reading of every followed,
 * non-exploratory query in a country (positions 1–30), in one store.
 */
export async function installTotals(
  db: Db,
  subject: string,
  country: string,
  store: Store,
  settings: EstimateSettings
): Promise<Map<string, number>> {
  const popularity = await popularityFor(db, subject, country);
  const totals = new Map<string, number>();
  for (const r of await latestPositions(db, subject, country, store, {})) {
    const e = estimateInstalls({ popularity: popularity.get(r.term) ?? null, position: r.position, rating: r.rating, country, store }, settings);
    if (e) totals.set(r.app, (totals.get(r.app) ?? 0) + e.installs);
  }
  return totals;
}

/** Each app's estimate summed over the latest readings of every followed query (exploratory included) in a country. */
export async function trafficTotals(db: Db, subject: string, country: string, store: Store, settings: EstimateSettings): Promise<Map<string, Traffic>> {
  const popularity = await popularityFor(db, subject, country);
  const out = new Map<string, Traffic>();
  const seen = new Set<string>();
  for (const r of await latestPositions(db, subject, country, store, { exploratory: true })) {
    const key = `${r.app} ${r.term}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const e = estimateInstalls({ popularity: popularity.get(r.term) ?? null, position: r.position, rating: r.rating, country, store }, settings);
    if (e) out.set(r.app, addTraffic(out.get(r.app) ?? NO_TRAFFIC, e));
  }
  return out;
}

