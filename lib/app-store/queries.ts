import type { PrismaClient } from "@prisma/client";

/**
 * Read-only queries over the App Store collector's tables (schema `parallax`,
 * written by collectors/app-store). Positions follow the order of Apple's
 * public Search API, which may differ from the store app.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

export const SOURCE = "apple-search-api";

const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

async function rows<T>(db: Db, sql: string, ...params: unknown[]): Promise<T[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as T[];
}

/** False when the collector's tables are missing, e.g. before its first run. */
export async function collectorReady(db: Db): Promise<boolean> {
  const [row] = await rows<{ ready: boolean }>(db, `SELECT to_regclass('parallax.subject') IS NOT NULL AS ready`);
  return Boolean(row?.ready);
}

export type SubjectSummary = {
  subject: string;
  /** Display name from the collector's config. */
  name: string;
  countries: string[];
  queries: number;
  lastObservedAt: Date | null;
  ownAppId: string | null;
  /** The stores switched on for the project, App Store first. */
  stores: ("app-store" | "google-play")[];
  playPackage: string | null;
};

/** The products the collector follows, with their countries in the order of its config. */
export async function listSubjects(db: Db): Promise<SubjectSummary[]> {
  const result = await rows<Record<string, unknown>>(
    db,
    `SELECT p.id AS subject, p.name, p.countries,
            (SELECT count(*) FROM parallax.tracked_query q WHERE q.subject = p.id AND q.active)::int AS queries,
            (SELECT max(observed_at) FROM parallax.store_search s WHERE s.subject = p.id AND s.source = $1 AND s.status = 'ok') AS last_observed_at,
            (SELECT app_id::text FROM parallax.own_app o WHERE o.subject = p.id AND o.source = $1) AS own_app_id,
            p.app_store, p.google_play, p.play_package
     FROM parallax.subject p ORDER BY p.name`,
    SOURCE
  );
  return result.map((r) => ({
    subject: String(r.subject),
    name: String(r.name),
    countries: (r.countries as string[]) ?? [],
    queries: Number(r.queries),
    lastObservedAt: (r.last_observed_at as Date | null) ?? null,
    ownAppId: str(r.own_app_id),
    stores: [...(r.app_store === false ? [] : (["app-store"] as const)), ...(r.google_play ? (["google-play"] as const) : [])],
    playPackage: str(r.play_package),
  }));
}

export type CollectionStatus = { day: string | null; ok: number; total: number; lastObservedAt: Date | null };

export async function collectionStatus(db: Db, subject: string, store: "app-store" | "google-play" = "app-store"): Promise<CollectionStatus> {
  const [ready] = await rows<{ ok: boolean }>(db, `SELECT to_regclass('parallax.play_search') IS NOT NULL AS ok`);
  if (store === "google-play" && !ready?.ok) return { day: null, ok: 0, total: 0, lastObservedAt: null };
  const [r] = await rows<Record<string, unknown>>(
    db,
    store === "app-store"
      ? `SELECT max(observed_on)::text AS day,
            count(*) FILTER (WHERE status = 'ok')::int AS ok, count(*)::int AS total,
            max(observed_at) FILTER (WHERE status = 'ok') AS last_observed_at
         FROM parallax.store_search
         WHERE subject = $1 AND source = $2
           AND observed_on = (SELECT max(observed_on) FROM parallax.store_search WHERE subject = $1 AND source = $2)`
      : `SELECT max(observed_on)::text AS day,
            count(*) FILTER (WHERE status = 'ok')::int AS ok, count(*)::int AS total,
            max(observed_at) FILTER (WHERE status = 'ok') AS last_observed_at
         FROM parallax.play_search
         WHERE subject = $1 AND $2::text IS NOT NULL
           AND observed_on = (SELECT max(observed_on) FROM parallax.play_search WHERE subject = $1)`,
    subject,
    SOURCE
  );
  return {
    day: str(r?.day),
    ok: Number(r?.ok ?? 0),
    total: Number(r?.total ?? 0),
    lastObservedAt: (r?.last_observed_at as Date | null) ?? null,
  };
}

export type QueryRow = {
  term: string;
  observedOn: string;
  results: number;
  ownPosition: number | null;
  leaders: AppRef[];
  newInTop10: AppRef[] | null;
};

/** An app as a table shows it: its store ID, for the link to its page, its name and icon. */
export type AppRef = { appId: string; name: string; icon: string | null };

function zipApps(ids: unknown, names: unknown, icons?: unknown): AppRef[] {
  const n = (names as string[] | null) ?? [];
  const ic = (icons as (string | null)[] | null) ?? [];
  return ((ids as string[] | null) ?? []).map((appId, i) => ({ appId: String(appId), name: n[i] ?? `App ${appId}`, icon: ic[i] ?? null }));
}

/** The icon of an App Store app, from the latest search that showed it or a snapshot of a followed one. */
const ICON = (appId: string) =>
  `coalesce((SELECT i.icon_url FROM parallax.app_icon i WHERE i.store = 'app-store' AND i.app = ${appId}::text),
     (SELECT a.icon_url FROM parallax.app_snapshot a WHERE a.app_id = ${appId} AND a.icon_url IS NOT NULL ORDER BY a.observed_on DESC LIMIT 1))`;

/** The latest reading of every query in a country, with the change in the top 10 against the reading before. */
export async function queriesFor(db: Db, subject: string, country: string): Promise<QueryRow[]> {
  const result = await rows<Record<string, unknown>>(
    db,
    `WITH latest AS (
       SELECT * FROM parallax.search_age WHERE subject = $1 AND source = $2 AND country = $3 AND age <= 2
         AND term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)
     ), own AS (
       SELECT app_id FROM parallax.own_app WHERE subject = $1 AND source = $2
     )
     SELECT cur.term, cur.observed_on::text AS observed_on, cur.result_count AS results,
       (SELECT min(position) FROM parallax.store_position WHERE search_id = cur.id AND app_id IN (SELECT app_id FROM own)) AS own_position,
       ARRAY(SELECT name FROM parallax.store_position WHERE search_id = cur.id AND position <= 10 ORDER BY position) AS leaders,
       ARRAY(SELECT app_id::text FROM parallax.store_position WHERE search_id = cur.id AND position <= 10 ORDER BY position) AS leader_ids,
       ARRAY(SELECT ${ICON("sp.app_id")} FROM parallax.store_position sp WHERE sp.search_id = cur.id AND sp.position <= 10 ORDER BY sp.position) AS leader_icons,
       CASE WHEN prev.id IS NULL THEN NULL ELSE ARRAY(
         SELECT p.name FROM parallax.store_position p
         WHERE p.search_id = cur.id AND p.position <= 10
           AND p.app_id NOT IN (SELECT app_id FROM parallax.store_position WHERE search_id = prev.id AND position <= 10)
         ORDER BY p.position) END AS new_in_top10,
       CASE WHEN prev.id IS NULL THEN NULL ELSE ARRAY(
         SELECT p.app_id::text FROM parallax.store_position p
         WHERE p.search_id = cur.id AND p.position <= 10
           AND p.app_id NOT IN (SELECT app_id FROM parallax.store_position WHERE search_id = prev.id AND position <= 10)
         ORDER BY p.position) END AS new_ids,
       CASE WHEN prev.id IS NULL THEN NULL ELSE ARRAY(
         SELECT ${ICON("p.app_id")} FROM parallax.store_position p
         WHERE p.search_id = cur.id AND p.position <= 10
           AND p.app_id NOT IN (SELECT app_id FROM parallax.store_position WHERE search_id = prev.id AND position <= 10)
         ORDER BY p.position) END AS new_icons
     FROM latest cur
     LEFT JOIN latest prev ON prev.term = cur.term AND prev.age = 2
     WHERE cur.age = 1
     ORDER BY cur.term`,
    subject,
    SOURCE,
    country
  );
  return result.map((r) => ({
    term: String(r.term),
    observedOn: String(r.observed_on),
    results: Number(r.results),
    ownPosition: num(r.own_position),
    leaders: zipApps(r.leader_ids, r.leaders, r.leader_icons),
    newInTop10: r.new_ids === null || r.new_ids === undefined ? null : zipApps(r.new_ids, r.new_in_top10, r.new_icons),
  }));
}

export type TopApp = {
  position: number;
  appId: string;
  name: string;
  icon: string | null;
  rating: number | null;
  ratings: number | null;
  /** Positions gained since the reading before; null: first reading, "new": not in the top 10 before. */
  change: number | "new" | null;
  own: boolean;
};

export async function topFor(db: Db, subject: string, country: string, term: string): Promise<TopApp[]> {
  const result = await rows<Record<string, unknown>>(
    db,
    `WITH cur AS (SELECT id FROM parallax.search_age WHERE subject = $1 AND source = $2 AND country = $3 AND term = $4 AND age = 1),
          prev AS (SELECT id FROM parallax.search_age WHERE subject = $1 AND source = $2 AND country = $3 AND term = $4 AND age = 2)
     SELECT p.position, p.app_id::text AS app_id, p.name, p.rating, p.rating_count, ${ICON("p.app_id")} AS icon,
       (SELECT count(*) FROM prev) > 0 AS has_prev,
       (SELECT min(b.position) FROM parallax.store_position b WHERE b.search_id = (SELECT id FROM prev) AND b.app_id = p.app_id) AS before,
       EXISTS (SELECT 1 FROM parallax.own_app o WHERE o.subject = $1 AND o.source = $2 AND o.app_id = p.app_id) AS own
     FROM parallax.store_position p
     WHERE p.search_id = (SELECT id FROM cur) AND p.position <= 10
     ORDER BY p.position`,
    subject,
    SOURCE,
    country,
    term
  );
  return result.map((r) => {
    const before = num(r.before);
    const position = Number(r.position);
    return {
      position,
      appId: String(r.app_id),
      name: String(r.name),
      icon: (r.icon as string | null) ?? null,
      rating: num(r.rating),
      ratings: num(r.rating_count),
      change: !r.has_prev ? null : before === null || before > 10 ? "new" : before - position,
      own: Boolean(r.own),
    };
  });
}

export type Competitor = { appId: string; name: string; icon: string | null; inTop10: number; inTop3: number; averagePosition: number; rating: number | null; ratings: number | null };

export async function competitorsFor(db: Db, subject: string, country: string, limit = 12): Promise<Competitor[]> {
  const result = await rows<Record<string, unknown>>(
    db,
    `SELECT p.app_id::text AS app_id, (array_agg(p.name ORDER BY s.term))[1] AS name, ${ICON("p.app_id")} AS icon,
            count(DISTINCT s.id)::int AS in_top10,
            count(DISTINCT s.id) FILTER (WHERE p.position <= 3)::int AS in_top3,
            round(avg(p.position), 1) AS average_position,
            max(p.rating) AS rating, max(p.rating_count) AS ratings
     FROM parallax.search_age s JOIN parallax.store_position p ON p.search_id = s.id AND p.position <= 10
     WHERE s.subject = $1 AND s.source = $2 AND s.country = $3 AND s.age = 1
       AND s.term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active AND importance <> 'exploratory')
       AND p.app_id NOT IN (SELECT app_id FROM parallax.own_app WHERE subject = $1 AND source = $2)
     GROUP BY p.app_id ORDER BY in_top10 DESC, average_position LIMIT $4::int`,
    subject,
    SOURCE,
    country,
    limit
  );
  return result.map((r) => ({
    appId: String(r.app_id),
    icon: (r.icon as string | null) ?? null,
    name: String(r.name),
    inTop10: Number(r.in_top10),
    inTop3: Number(r.in_top3),
    averagePosition: Number(r.average_position),
    rating: num(r.rating),
    ratings: num(r.ratings),
  }));
}

export type HistorySeries = { appId: string; name: string; own: boolean; points: { day: string; position: number }[] };

/** Positions over time of the current top 5 and our app. */
export async function historyFor(db: Db, subject: string, country: string, term: string): Promise<{ days: string[]; series: HistorySeries[] }> {
  const result = await rows<Record<string, unknown>>(
    db,
    `WITH apps AS (
       SELECT p.app_id, min(p.name) AS name, bool_or(o.app_id IS NOT NULL) AS own
       FROM parallax.search_age s JOIN parallax.store_position p ON p.search_id = s.id
       LEFT JOIN parallax.own_app o ON o.subject = s.subject AND o.source = s.source AND o.app_id = p.app_id
       WHERE s.subject = $1 AND s.source = $2 AND s.country = $3 AND s.term = $4 AND s.age = 1
         AND (p.position <= 5 OR o.app_id IS NOT NULL)
       GROUP BY p.app_id
     )
     SELECT h.observed_on::text AS day, a.app_id::text AS app_id, a.name, a.own, min(p.position) AS position
     FROM parallax.search_age h
     CROSS JOIN apps a
     LEFT JOIN parallax.store_position p ON p.search_id = h.id AND p.app_id = a.app_id
     WHERE h.subject = $1 AND h.source = $2 AND h.country = $3 AND h.term = $4
     GROUP BY h.observed_on, a.app_id, a.name, a.own ORDER BY h.observed_on`,
    subject,
    SOURCE,
    country,
    term
  );
  const days = [...new Set(result.map((r) => String(r.day)))];
  const byApp = new Map<string, HistorySeries>();
  for (const r of result) {
    const id = String(r.app_id);
    const series = byApp.get(id) ?? { appId: id, name: String(r.name), own: Boolean(r.own), points: [] };
    if (r.position !== null) series.points.push({ day: String(r.day), position: Number(r.position) });
    byApp.set(id, series);
  }
  return { days, series: [...byApp.values()] };
}

export type ListingChange = {
  seen: Date;
  /** Seen in the last 30 days. */
  recent: boolean;
  appId: string;
  name: string;
  icon: string | null;
  url: string | null;
  changes: string[];
};

export async function listingChangesFor(db: Db, country: string, sinceDays = 90, limit = 50): Promise<ListingChange[]> {
  const result = await rows<Record<string, unknown>>(
    db,
    `SELECT first_seen, app_id::text AS app_id, name, url, old_name, version, old_version, price, old_price, ${ICON("app_id")} AS icon,
            description IS DISTINCT FROM old_description AS description_changed,
            first_seen > now() - interval '30 days' AS recent
     FROM parallax.listing_change
     WHERE source = $1 AND country = $2 AND first_seen > now() - make_interval(days => $3::int)
     ORDER BY first_seen DESC LIMIT $4::int`,
    SOURCE,
    country,
    sinceDays,
    limit
  );
  return result.map((r) => {
    const changes: string[] = [];
    if (r.old_name !== r.name) changes.push(`Name: ${r.old_name} → ${r.name}`);
    if (r.price !== r.old_price) changes.push(`Price: ${r.old_price ?? "–"} → ${r.price ?? "–"}`);
    if (r.version !== r.old_version) changes.push(`Version ${r.version ?? "–"}`);
    if (r.description_changed) changes.push("Description");
    return { seen: r.first_seen as Date, recent: Boolean(r.recent), appId: String(r.app_id), name: String(r.name),
    icon: (r.icon as string | null) ?? null, url: str(r.url), changes };
  });
}

/** The product the pages show, or null when the collector does not know it. */
export async function subjectInfo(db: Db, subject: string): Promise<SubjectSummary | null> {
  if (!(await collectorReady(db))) return null;
  return (await listSubjects(db)).find((s) => s.subject === subject) ?? null;
}
