import type { PrismaClient } from "@prisma/client";
import { SOURCE } from "./queries";
import { storeTables, visibility, type Store } from "./performance";
import { trafficTotals } from "@/lib/estimate/serp";
import type { EstimateSettings, Traffic } from "@/lib/estimate/model";

/**
 * Every app in our searches in one country and store: the apps in the top 10 of any
 * followed query's latest reading, plus our own and the followed ones. Computed when
 * asked, from the readings; the tables of Performance and Competitors read it.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export type SearchApp = {
  id: string;
  name: string;
  icon: string | null;
  rating: number | null;
  /** App Store: ratings in this store; Google Play: worldwide, known for followed apps only. */
  ratings: number | null;
  inTop10: number;
  inTop3: number;
  /** Over its top-10 places only; null when it has none. */
  averagePosition: number | null;
  /** 0–100 over the followed queries here, latest readings. */
  visibility: number;
  /** Visibility per day, last 30 days, oldest first, over the queries read on every one of those days. */
  trend: number[];
  /** Queries where it moved 5 places or more, or into or out of the top 10, since the reading before. */
  bigMoves: number;
  traffic: Traffic | null;
  followed: "own" | "auto" | "manual" | null;
};

const POINTS = `CASE WHEN p.position = 1 THEN 100 WHEN p.position <= 3 THEN 70 WHEN p.position <= 10 THEN 40 WHEN p.position <= 50 THEN 10 ELSE 0 END`;

export async function searchApps(db: Db, subject: string, country: string, store: Store, settings: EstimateSettings): Promise<SearchApp[]> {
  const t = storeTables(store);
  const active = `SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active`;
  // Positions 1–50 of the latest two readings of every followed query.
  const positions = await rows(
    db,
    `SELECT s.term, s.age, p.${t.key} AS app, p.position, p.name, p.rating${store === "app-store" ? ", p.rating_count" : ", NULL::bigint AS rating_count"}
     FROM ${t.ages} s JOIN ${t.positions} p ON p.search_id = s.id AND p.position <= 50
     WHERE s.subject = $1 ${t.source} AND s.country = $3 AND s.age <= 2 AND s.term IN (${active})`,
    subject,
    SOURCE,
    country
  );
  const terms = [...new Set(positions.filter((r) => Number(r.age) === 1).map((r) => String(r.term)))];
  const followedRows =
    store === "app-store"
      ? await rows(db, `SELECT app_id::text AS app, origin FROM parallax.watched_app WHERE subject = $1 AND source = $2 AND country = $3 AND active`, subject, SOURCE, country)
      : await rows(
          db,
          `SELECT package AS app, origin FROM parallax.play_app WHERE subject = $1 AND country = $2 AND active
           UNION SELECT play_package, 'own' FROM parallax.subject WHERE id = $1 AND play_package IS NOT NULL AND $3::text IS NOT NULL`,
          subject,
          country,
          SOURCE
        );
  const followed = new Map(followedRows.map((r) => [String(r.app), String(r.origin) as SearchApp["followed"]]));
  const universe = new Set([...positions.filter((r) => Number(r.age) === 1 && Number(r.position) <= 10).map((r) => String(r.app)), ...followed.keys()]);
  if (!universe.size) return [];
  const ids = [...universe];

  // Names, icons and ratings for apps that are not in a reading (followed ones), from their snapshots.
  const facts =
    store === "app-store"
      ? await rows(
          db,
          `SELECT u.app, (SELECT name FROM parallax.app_snapshot s WHERE s.app_id::text = u.app ORDER BY s.country = $2 DESC, observed_on DESC LIMIT 1) AS name,
             coalesce((SELECT icon_url FROM parallax.app_icon WHERE store = 'app-store' AND app = u.app),
                      (SELECT icon_url FROM parallax.app_snapshot s WHERE s.app_id::text = u.app AND icon_url IS NOT NULL ORDER BY observed_on DESC LIMIT 1)) AS icon,
             (SELECT rating FROM parallax.app_snapshot s WHERE s.app_id::text = u.app AND s.country = $2 ORDER BY observed_on DESC LIMIT 1) AS rating,
             (SELECT rating_count FROM parallax.app_snapshot s WHERE s.app_id::text = u.app AND s.country = $2 ORDER BY observed_on DESC LIMIT 1) AS ratings
           FROM unnest($1::text[]) AS u(app)`,
          ids,
          country
        )
      : await rows(
          db,
          `SELECT u.app, (SELECT name FROM parallax.play_snapshot s WHERE s.package = u.app ORDER BY s.country = $2 DESC, observed_on DESC LIMIT 1) AS name,
             coalesce((SELECT icon_url FROM parallax.app_icon WHERE store = 'google-play' AND app = u.app),
                      (SELECT icon_url FROM parallax.play_snapshot s WHERE s.package = u.app AND icon_url IS NOT NULL ORDER BY observed_on DESC LIMIT 1)) AS icon,
             (SELECT score FROM parallax.play_snapshot s WHERE s.package = u.app AND s.country = $2 ORDER BY observed_on DESC LIMIT 1) AS rating,
             (SELECT ratings FROM parallax.play_snapshot s WHERE s.package = u.app ORDER BY observed_on DESC LIMIT 1) AS ratings
           FROM unnest($1::text[]) AS u(app)`,
          ids,
          country
        );
  const factBy = new Map(facts.map((f) => [String(f.app), f]));

  // Visibility per day over 30 days, for the trend.
  const trendRows = await rows(
    db,
    `WITH r AS (
       SELECT id, term, observed_on FROM ${t.searches} s
       WHERE s.subject = $1 ${t.source} AND s.country = $3 AND s.status = 'ok' AND s.observed_on > current_date - 30 AND s.term IN (${active})
     ), stable AS (
       -- Only queries read on every day of the window, so adding a query does not read as a fall.
       SELECT term FROM r GROUP BY term HAVING count(DISTINCT observed_on) = (SELECT count(DISTINCT observed_on) FROM r)
     ), s AS (SELECT id, observed_on FROM r WHERE term IN (SELECT term FROM stable)),
     days AS (SELECT observed_on, count(*) AS n FROM s GROUP BY observed_on)
     SELECT d.observed_on::text AS day, p.${t.key} AS app, round(sum(${POINTS}) / d.n) AS vis
     FROM days d JOIN s ON s.observed_on = d.observed_on JOIN ${t.positions} p ON p.search_id = s.id AND p.position <= 50 AND p.${t.key} = ANY($4::text[])
     GROUP BY d.observed_on, d.n, p.${t.key}`,
    subject,
    SOURCE,
    country,
    ids
  );
  const days = [...new Set(trendRows.map((r) => String(r.day)))].sort();
  const traffic = await trafficTotals(db, subject, country, store, settings);

  return ids
    .map((id) => {
      const cur = new Map<string, Record<string, unknown>>();
      const prev = new Map<string, number>();
      for (const r of positions) {
        if (String(r.app) !== id) continue;
        if (Number(r.age) === 1) {
          if (!cur.has(String(r.term)) || Number(r.position) < Number(cur.get(String(r.term))!.position)) cur.set(String(r.term), r);
        } else if (!prev.has(String(r.term)) || Number(r.position) < prev.get(String(r.term))!) prev.set(String(r.term), Number(r.position));
      }
      const top10 = [...cur.values()].map((r) => Number(r.position)).filter((p) => p <= 10);
      const any = [...cur.values()][0];
      const fact = factBy.get(id);
      const bigMoves = terms.filter((term) => {
        const a = prev.get(term) ?? null;
        const b = cur.has(term) ? Number(cur.get(term)!.position) : null;
        if (!positions.some((r) => String(r.term) === term && Number(r.age) === 2)) return false;
        if (a === null && b === null) return false;
        if ((a === null) !== (b === null)) return (a ?? b!) <= 10;
        return Math.abs(a! - b!) >= 5 || (a! <= 10) !== (b! <= 10);
      }).length;
      const byDay = new Map(trendRows.filter((r) => String(r.app) === id).map((r) => [String(r.day), Number(r.vis)]));
      return {
        id,
        name: String(any?.name ?? fact?.name ?? id),
        icon: (fact?.icon as string | null) ?? null,
        rating: num(any?.rating) ?? num(fact?.rating),
        ratings: num(any?.rating_count) ?? num(fact?.ratings),
        inTop10: top10.length,
        inTop3: top10.filter((p) => p <= 3).length,
        averagePosition: top10.length ? Math.round((top10.reduce((a, p) => a + p, 0) / top10.length) * 10) / 10 : null,
        visibility: visibility(terms.map((term) => (cur.has(term) ? Number(cur.get(term)!.position) : null))),
        trend: days.map((d) => byDay.get(d) ?? 0),
        bigMoves,
        traffic: traffic.get(id) ?? null,
        followed: followed.get(id) ?? null,
      };
    })
    .sort((a, b) => b.visibility - a.visibility || b.inTop10 - a.inTop10 || a.name.localeCompare(b.name));
}
