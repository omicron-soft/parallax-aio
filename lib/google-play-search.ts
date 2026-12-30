import type { PrismaClient } from "@prisma/client";
import { groupTopics, type TopicRow } from "@/lib/app-store/keywords";

/**
 * Google Play search positions the collector reads in a browser, once a day per
 * query and country (collectors/app-store/src/play-search.js). Same shape as the
 * App Store's queries, keyed by package names.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

export type PlayAppRef = { package: string; name: string; icon: string | null };

/**
 * How hard a Google Play query is, 0–100. Its search page shows no rating counts, so this
 * reads the stars of the first ten (3.0 or less counts as weak, 5.0 as strong; no rating as
 * weak) and how full the first page is (30 apps). Not comparable one to one with the App
 * Store's difficulty, which weighs rating counts.
 */
export function playDifficulty(topTenRatings: (number | null)[], results: number): number {
  const strength = topTenRatings.length
    ? topTenRatings.reduce<number>((sum, r) => sum + (r === null ? 0 : Math.min(1, Math.max(0, (r - 3) / 2))), 0) / topTenRatings.length
    : 0;
  return Math.round(100 * (0.6 * strength + 0.4 * Math.min(1, results / 30)));
}

export type PlayQueryRow = {
  /** 0–100, see playDifficulty. */
  difficulty: number;
  term: string;
  observedOn: string;
  results: number;
  ownPosition: number | null;
  leaders: PlayAppRef[];
  /** null on the first reading. */
  newInTop10: PlayAppRef[] | null;
};

export type PlayStrongest = { package: string; name: string; icon: string | null; inTop10: number; inTop3: number; averagePosition: number };

export async function playSearchReady(db: Db): Promise<boolean> {
  const [r] = await rows(db, `SELECT to_regclass('parallax.play_search') IS NOT NULL AS ready`);
  return Boolean(r?.ready);
}

function apps(packages: unknown, names: unknown, icons: unknown): PlayAppRef[] {
  const n = (names as (string | null)[] | null) ?? [];
  const ic = (icons as (string | null)[] | null) ?? [];
  return ((packages as string[] | null) ?? []).map((p, i) => ({ package: String(p), name: n[i] ?? String(p), icon: ic[i] ?? null }));
}

/** The icon of a Google Play app: from the latest search that showed it, or a snapshot of a followed one. */
const ICON = (pkg: string) =>
  `coalesce((SELECT i.icon_url FROM parallax.app_icon i WHERE i.store = 'google-play' AND i.app = ${pkg}),
     (SELECT a.icon_url FROM parallax.play_snapshot a WHERE a.package = ${pkg} AND a.icon_url IS NOT NULL ORDER BY a.observed_on DESC LIMIT 1))`;

/** The latest reading of each followed query in a country, with newcomers to its top 10. */
export async function playQueriesFor(db: Db, subject: string, country: string, ownPackage: string | null): Promise<PlayQueryRow[]> {
  const result = await rows(
    db,
    `WITH latest AS (
       SELECT * FROM parallax.play_search_age WHERE subject = $1 AND country = $2 AND age <= 2
         AND term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)
     )
     SELECT cur.term, cur.observed_on::text AS observed_on, cur.result_count AS results,
       ARRAY(SELECT rating::float FROM parallax.play_search_position WHERE search_id = cur.id AND position <= 10 ORDER BY position) AS top_ratings,
       (SELECT min(position) FROM parallax.play_search_position WHERE search_id = cur.id AND package = $3) AS own_position,
       ARRAY(SELECT package FROM parallax.play_search_position WHERE search_id = cur.id AND position <= 10 ORDER BY position) AS leader_ids,
       ARRAY(SELECT name FROM parallax.play_search_position WHERE search_id = cur.id AND position <= 10 ORDER BY position) AS leaders,
       ARRAY(SELECT ${ICON("sp.package")} FROM parallax.play_search_position sp WHERE sp.search_id = cur.id AND sp.position <= 10 ORDER BY sp.position) AS leader_icons,
       CASE WHEN prev.id IS NULL THEN NULL ELSE ARRAY(
         SELECT p.package FROM parallax.play_search_position p WHERE p.search_id = cur.id AND p.position <= 10
           AND p.package NOT IN (SELECT package FROM parallax.play_search_position WHERE search_id = prev.id AND position <= 10)
         ORDER BY p.position) END AS new_ids,
       CASE WHEN prev.id IS NULL THEN NULL ELSE ARRAY(
         SELECT p.name FROM parallax.play_search_position p WHERE p.search_id = cur.id AND p.position <= 10
           AND p.package NOT IN (SELECT package FROM parallax.play_search_position WHERE search_id = prev.id AND position <= 10)
         ORDER BY p.position) END AS new_names,
       CASE WHEN prev.id IS NULL THEN NULL ELSE ARRAY(
         SELECT ${ICON("p.package")} FROM parallax.play_search_position p WHERE p.search_id = cur.id AND p.position <= 10
           AND p.package NOT IN (SELECT package FROM parallax.play_search_position WHERE search_id = prev.id AND position <= 10)
         ORDER BY p.position) END AS new_icons
     FROM latest cur LEFT JOIN latest prev ON prev.term = cur.term AND prev.age = 2
     WHERE cur.age = 1
     ORDER BY cur.term`,
    subject,
    country,
    ownPackage
  );
  return result.map((r) => ({
    difficulty: playDifficulty(((r.top_ratings as (number | null)[] | null) ?? []).map((x) => (x === null ? null : Number(x))), Number(r.results)),
    term: String(r.term),
    observedOn: String(r.observed_on),
    results: Number(r.results),
    ownPosition: r.own_position === null || r.own_position === undefined ? null : Number(r.own_position),
    leaders: apps(r.leader_ids, r.leaders, r.leader_icons),
    newInTop10: r.new_ids === null || r.new_ids === undefined ? null : apps(r.new_ids, r.new_names, r.new_icons),
  }));
}

/** Apps by how many followed, non-exploratory queries they are in the top 10 of, without our own. */
export async function playStrongest(db: Db, subject: string, country: string, ownPackage: string | null, limit = 12): Promise<PlayStrongest[]> {
  const result = await rows(
    db,
    `SELECT p.package, (array_agg(p.name ORDER BY s.term))[1] AS name, ${ICON("p.package")} AS icon,
       count(DISTINCT s.id)::int AS in_top10,
       count(DISTINCT s.id) FILTER (WHERE p.position <= 3)::int AS in_top3,
       round(avg(p.position), 1) AS average_position
     FROM parallax.play_search_age s JOIN parallax.play_search_position p ON p.search_id = s.id AND p.position <= 10
     WHERE s.subject = $1 AND s.country = $2 AND s.age = 1
       AND s.term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active AND importance <> 'exploratory')
       AND p.package IS DISTINCT FROM $3
     GROUP BY p.package ORDER BY in_top10 DESC, average_position LIMIT $4::int`,
    subject,
    country,
    ownPackage,
    limit
  );
  return result.map((r) => ({
    package: String(r.package),
    name: String(r.name ?? r.package),
    icon: (r.icon as string | null) ?? null,
    inTop10: Number(r.in_top10),
    inTop3: Number(r.in_top3),
    averagePosition: Number(r.average_position),
  }));
}

/** Topics against countries for Google Play: which queries cover each topic there, our position or the number of results. */
export async function playTopicMatrix(db: Db, subject: string, countries: string[], ownPackage: string | null): Promise<TopicRow[]> {
  const result = await rows(
    db,
    `SELECT q.term, coalesce(q.topic, q.term) AS topic, q.countries, s.country, s.result_count,
       (SELECT min(p.position) FROM parallax.play_search_position p WHERE p.search_id = s.id AND p.package = $2) AS own_position
     FROM parallax.tracked_query q
     LEFT JOIN parallax.play_search_age s ON s.subject = q.subject AND s.term = q.term AND s.age = 1
     WHERE q.subject = $1 AND q.active
     ORDER BY 2, q.term`,
    subject,
    ownPackage
  );
  return groupTopics(result, countries);
}

export type PlayTopApp = {
  position: number;
  package: string;
  name: string;
  icon: string | null;
  rating: number | null;
  /** Places gained since the reading before; null on the first reading, "new" when it was not in the top 10. */
  change: number | "new" | null;
  own: boolean;
};

/** The top 10 of one query in a country, latest reading, with the change against the one before. */
export async function playTopFor(db: Db, subject: string, country: string, term: string, ownPackage: string | null): Promise<PlayTopApp[]> {
  const result = await rows(
    db,
    `WITH cur AS (SELECT id FROM parallax.play_search_age WHERE subject = $1 AND country = $2 AND term = $3 AND age = 1),
          prev AS (SELECT id FROM parallax.play_search_age WHERE subject = $1 AND country = $2 AND term = $3 AND age = 2)
     SELECT p.position, p.package, p.name, p.rating, ${ICON("p.package")} AS icon,
       (SELECT count(*) FROM prev) > 0 AS has_prev,
       (SELECT min(b.position) FROM parallax.play_search_position b WHERE b.search_id = (SELECT id FROM prev) AND b.package = p.package) AS before
     FROM parallax.play_search_position p
     WHERE p.search_id = (SELECT id FROM cur) AND p.position <= 10
     ORDER BY p.position`,
    subject,
    country,
    term
  );
  return result.map((r) => {
    const before = r.before === null || r.before === undefined ? null : Number(r.before);
    return {
      position: Number(r.position),
      package: String(r.package),
      name: String(r.name ?? r.package),
      icon: (r.icon as string | null) ?? null,
      rating: r.rating === null || r.rating === undefined ? null : Number(r.rating),
      change: !r.has_prev ? null : before === null || before > 10 ? "new" : before - Number(r.position),
      own: ownPackage !== null && String(r.package) === ownPackage,
    };
  });
}

export type PlayAppOption = { package: string; name: string; own: boolean };

/** Our app (if its package is set), then the apps followed here, most rated first: the Performance picker. */
export async function playAppOptions(db: Db, subject: string, country: string, ownPackage: string | null): Promise<PlayAppOption[]> {
  const result = await rows(
    db,
    `SELECT a.package, a.origin = 'own' OR a.package = $3 AS own,
       coalesce((SELECT s.name FROM parallax.play_snapshot s WHERE s.package = a.package ORDER BY s.country = $2 DESC, s.observed_on DESC LIMIT 1), a.package) AS name,
       (SELECT s.ratings FROM parallax.play_snapshot s WHERE s.package = a.package ORDER BY s.observed_on DESC LIMIT 1) AS ratings
     FROM parallax.play_app a WHERE a.subject = $1 AND a.country = $2 AND a.active
     ORDER BY own DESC, ratings DESC NULLS LAST, name`,
    subject,
    country,
    ownPackage
  );
  return result.map((r) => ({ package: String(r.package), name: String(r.name), own: Boolean(r.own) }));
}
