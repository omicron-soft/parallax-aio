import type { PrismaClient } from "@prisma/client";
import { SOURCE } from "./queries";

/**
 * Read and write the competitor watch list and read what the collector keeps
 * about each app (collectors/app-store/src/competitors.js): daily snapshots,
 * versions with release notes, and reviews.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe">;

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

export async function competitorsReady(db: Db): Promise<boolean> {
  const [r] = await rows(db, `SELECT to_regclass('parallax.watched_app') IS NOT NULL AS ready`);
  return Boolean(r?.ready);
}

export type WatchedApp = {
  appId: string;
  origin: "auto" | "manual" | "own";
  name: string | null;
  seller: string | null;
  iconUrl: string | null;
  rating: number | null;
  ratingCount: number | null;
  /** New ratings since the snapshot about 7 and 30 days earlier; null when there is no such snapshot yet. */
  ratings7: number | null;
  ratings30: number | null;
  version: string | null;
  versionDate: Date | null;
  reviews30: number;
  reviewRating30: number | null;
};

export async function watchList(db: Db, subject: string, country: string): Promise<WatchedApp[]> {
  const result = await rows(
    db,
    `WITH w AS (
       SELECT app_id, origin FROM parallax.watched_app WHERE subject = $1 AND source = $2 AND country = $3 AND active
     ), latest AS (
       SELECT DISTINCT ON (s.app_id) s.* FROM parallax.app_snapshot s JOIN w USING (app_id)
       WHERE s.source = $2 AND s.country = $3 ORDER BY s.app_id, s.observed_on DESC
     )
     SELECT w.app_id::text AS app_id, w.origin, l.name, l.seller, l.icon_url, l.rating, l.rating_count, l.version, l.version_date,
       l.rating_count - (SELECT rating_count FROM parallax.app_snapshot o WHERE o.source = $2 AND o.country = $3 AND o.app_id = w.app_id
                         AND o.observed_on <= l.observed_on - 7 ORDER BY o.observed_on DESC LIMIT 1) AS ratings7,
       l.rating_count - (SELECT rating_count FROM parallax.app_snapshot o WHERE o.source = $2 AND o.country = $3 AND o.app_id = w.app_id
                         AND o.observed_on <= l.observed_on - 30 ORDER BY o.observed_on DESC LIMIT 1) AS ratings30,
       (SELECT count(*) FROM parallax.app_review r WHERE r.source = $2 AND r.country = $3 AND r.app_id = w.app_id
          AND r.published_at > now() - interval '30 days')::int AS reviews30,
       (SELECT round(avg(rating), 1) FROM parallax.app_review r WHERE r.source = $2 AND r.country = $3 AND r.app_id = w.app_id
          AND r.published_at > now() - interval '30 days') AS review_rating30
     FROM w LEFT JOIN latest l ON l.app_id = w.app_id
     ORDER BY w.origin = 'own' DESC, l.rating_count DESC NULLS LAST`,
    subject,
    SOURCE,
    country
  );
  return result.map((r) => ({
    appId: String(r.app_id),
    origin: r.origin as WatchedApp["origin"],
    name: str(r.name),
    seller: str(r.seller),
    iconUrl: str(r.icon_url),
    rating: num(r.rating),
    ratingCount: num(r.rating_count),
    ratings7: num(r.ratings7),
    ratings30: num(r.ratings30),
    version: str(r.version),
    versionDate: (r.version_date as Date | null) ?? null,
    reviews30: Number(r.reviews30 ?? 0),
    reviewRating30: num(r.review_rating30),
  }));
}

export type Update = { appId: string; name: string; iconUrl: string | null; version: string; releasedAt: Date | null; notes: string | null };

/** Versions of watched apps released in the last `days` days, newest first. */
export async function recentUpdates(db: Db, subject: string, country: string, days = 30, limit = 30): Promise<Update[]> {
  const result = await rows(
    db,
    `SELECT v.app_id::text AS app_id, v.version, v.released_at, v.release_notes,
       (SELECT name FROM parallax.app_snapshot s WHERE s.source = v.source AND s.country = v.country AND s.app_id = v.app_id ORDER BY observed_on DESC LIMIT 1) AS name,
       (SELECT icon_url FROM parallax.app_snapshot s WHERE s.source = v.source AND s.country = v.country AND s.app_id = v.app_id ORDER BY observed_on DESC LIMIT 1) AS icon_url
     FROM parallax.app_version v
     JOIN parallax.watched_app w ON w.subject = $1 AND w.source = v.source AND w.country = v.country AND w.app_id = v.app_id AND w.active
     WHERE v.source = $2 AND v.country = $3 AND v.released_at > now() - make_interval(days => $4::int)
     ORDER BY v.released_at DESC LIMIT $5::int`,
    subject,
    SOURCE,
    country,
    days,
    limit
  );
  return result.map((r) => ({
    appId: String(r.app_id),
    name: String(r.name ?? r.app_id),
    iconUrl: str(r.icon_url),
    version: String(r.version),
    releasedAt: (r.released_at as Date | null) ?? null,
    notes: str(r.release_notes),
  }));
}

export type AppSnapshot = {
  name: string;
  seller: string | null;
  iconUrl: string | null;
  url: string | null;
  price: string | null;
  version: string | null;
  versionDate: Date | null;
  rating: number | null;
  ratingCount: number | null;
  screenshots: string[];
  observedOn: string;
};

export type TimelineItem =
  | { kind: "version"; at: Date; version: string; notes: string | null }
  | { kind: "screenshots"; at: Date; before: number; after: number }
  | { kind: "listing"; at: Date; changes: string[] };

export type Review = { id: string; rating: number; title: string | null; body: string | null; version: string | null; publishedAt: Date };

export type AppDetail = {
  snapshot: AppSnapshot | null;
  watched: { origin: string; active: boolean } | null;
  timeline: TimelineItem[];
  positions: { term: string; position: number; results: number }[];
  ratingHistory: { day: string; ratingCount: number | null; rating: number | null }[];
  reviewStats: { total: number; byRating: Record<number, number>; average: number | null };
  reviews: Review[];
};

export async function appDetail(
  db: Db,
  subject: string,
  country: string,
  appId: string,
  { stars, page = 1, pageSize = 20 }: { stars?: number; page?: number; pageSize?: number } = {}
): Promise<AppDetail> {
  const [snap] = await rows(
    db,
    `SELECT *, observed_on::text AS day FROM parallax.app_snapshot WHERE source = $1 AND country = $2 AND app_id = $3::bigint
     ORDER BY observed_on DESC LIMIT 1`,
    SOURCE,
    country,
    appId
  );
  const [w] = await rows(
    db,
    `SELECT origin, active FROM parallax.watched_app WHERE subject = $1 AND source = $2 AND country = $3 AND app_id = $4::bigint`,
    subject,
    SOURCE,
    country,
    appId
  );
  const versions = await rows(
    db,
    `SELECT version, coalesce(released_at, first_seen) AS at, release_notes FROM parallax.app_version
     WHERE source = $1 AND country = $2 AND app_id = $3::bigint ORDER BY coalesce(released_at, first_seen) DESC LIMIT 50`,
    SOURCE,
    country,
    appId
  );
  const shots = await rows(
    db,
    `SELECT observed_at AS at, jsonb_array_length(screenshots) AS after, jsonb_array_length(prev) AS before FROM (
       SELECT observed_at, screenshots, lag(screenshots) OVER (ORDER BY observed_on) AS prev
       FROM parallax.app_snapshot WHERE source = $1 AND country = $2 AND app_id = $3::bigint) s
     WHERE prev IS NOT NULL AND screenshots IS DISTINCT FROM prev ORDER BY observed_at DESC LIMIT 20`,
    SOURCE,
    country,
    appId
  );
  const listing = await rows(
    db,
    `SELECT first_seen AS at, name, old_name, price, old_price, description IS DISTINCT FROM old_description AS description
     FROM parallax.listing_change WHERE source = $1 AND country = $2 AND app_id = $3::bigint ORDER BY first_seen DESC LIMIT 20`,
    SOURCE,
    country,
    appId
  );
  const positions = await rows(
    db,
    `SELECT s.term, min(p.position) AS position, max(s.result_count) AS results FROM parallax.search_age s
     JOIN parallax.store_position p ON p.search_id = s.id AND p.app_id = $4::bigint
     WHERE s.subject = $1 AND s.source = $2 AND s.country = $3 AND s.age = 1 GROUP BY s.term ORDER BY 2`,
    subject,
    SOURCE,
    country,
    appId
  );
  const history = await rows(
    db,
    `SELECT observed_on::text AS day, rating_count, rating FROM parallax.app_snapshot
     WHERE source = $1 AND country = $2 AND app_id = $3::bigint ORDER BY observed_on`,
    SOURCE,
    country,
    appId
  );
  const stats = await rows(
    db,
    `SELECT rating, count(*)::int AS n FROM parallax.app_review WHERE source = $1 AND country = $2 AND app_id = $3::bigint GROUP BY rating`,
    SOURCE,
    country,
    appId
  );
  const reviews = await rows(
    db,
    `SELECT review_id, rating, title, body, version, published_at FROM parallax.app_review
     WHERE source = $1 AND country = $2 AND app_id = $3::bigint AND ($4::int IS NULL OR rating = $4::int)
     ORDER BY published_at DESC, review_id LIMIT $5::int OFFSET $6::int`,
    SOURCE,
    country,
    appId,
    stars ?? null,
    pageSize,
    (Math.max(1, page) - 1) * pageSize
  );

  const timeline: TimelineItem[] = [
    ...versions.map((v) => ({ kind: "version" as const, at: v.at as Date, version: String(v.version), notes: str(v.release_notes) })),
    ...shots.map((s) => ({ kind: "screenshots" as const, at: s.at as Date, before: Number(s.before), after: Number(s.after) })),
    ...listing.map((l) => {
      const changes: string[] = [];
      if (l.old_name !== l.name) changes.push(`Name: ${l.old_name} → ${l.name}`);
      if (l.price !== l.old_price) changes.push(`Price: ${l.old_price ?? "–"} → ${l.price ?? "–"}`);
      if (l.description) changes.push("Description rewritten");
      return { kind: "listing" as const, at: l.at as Date, changes };
    }).filter((l) => l.changes.length > 0),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const byRating: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const s of stats) byRating[Number(s.rating)] = Number(s.n);
  const total = Object.values(byRating).reduce((a, b) => a + b, 0);
  const average = total ? Object.entries(byRating).reduce((a, [k, n]) => a + Number(k) * n, 0) / total : null;

  return {
    snapshot: snap
      ? {
          name: String(snap.name),
          seller: str(snap.seller),
          iconUrl: str(snap.icon_url),
          url: str(snap.url),
          price: str(snap.price),
          version: str(snap.version),
          versionDate: (snap.version_date as Date | null) ?? null,
          rating: num(snap.rating),
          ratingCount: num(snap.rating_count),
          screenshots: Array.isArray(snap.screenshots) ? (snap.screenshots as string[]) : [],
          observedOn: String(snap.day),
        }
      : null,
    watched: w ? { origin: String(w.origin), active: Boolean(w.active) } : null,
    timeline,
    positions: positions.map((p) => ({ term: String(p.term), position: Number(p.position), results: Number(p.results) })),
    ratingHistory: history.map((h) => ({ day: String(h.day), ratingCount: num(h.rating_count), rating: num(h.rating) })),
    reviewStats: { total, byRating, average },
    reviews: reviews.map((r) => ({
      id: String(r.review_id),
      rating: Number(r.rating),
      title: str(r.title),
      body: str(r.body),
      version: str(r.version),
      publishedAt: r.published_at as Date,
    })),
  };
}

/** An App Store ID from a store URL ("…/id1513629447") or the digits alone; null otherwise. */
export function parseAppId(input: string): string | null {
  const text = input.trim();
  const match = text.match(/(?:^|\/id)(\d{6,12})(?:\D|$)/);
  return match ? match[1] : null;
}

export async function watchApp(db: Db, subject: string, countries: string[], appId: string): Promise<void> {
  for (const country of countries) {
    await db.$executeRawUnsafe(
      `INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ($1, $2, $3, $4::bigint, 'manual')
       ON CONFLICT (subject, source, country, app_id) DO UPDATE SET active = true,
         origin = CASE WHEN parallax.watched_app.origin = 'own' THEN 'own' ELSE 'manual' END`,
      subject,
      SOURCE,
      country,
      appId
    );
  }
}

/** Stops following an app in one country. It becomes a manual entry, so the automatic pick does not bring it back. */
export async function unwatchApp(db: Db, subject: string, country: string, appId: string): Promise<void> {
  await db.$executeRawUnsafe(
    `UPDATE parallax.watched_app SET active = false, origin = CASE WHEN origin = 'own' THEN 'own' ELSE 'manual' END
     WHERE subject = $1 AND source = $2 AND country = $3 AND app_id = $4::bigint`,
    subject,
    SOURCE,
    country,
    appId
  );
}

// ============ Charts ============

export type MonthlyReviews = {
  months: string[];
  apps: {
    appId: string;
    name: string;
    iconUrl: string | null;
    own: boolean;
    /** Months before the oldest review Apple's feed still served are null: no data, not zero. */
    total: (number | null)[];
    average: (number | null)[];
    stars: Record<1 | 2 | 3 | 4 | 5, (number | null)[]>;
  }[];
};

function lastMonths(count: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

/**
 * Reviews per month and star rating for followed apps in one country. Apple's
 * feed serves only the 500 newest reviews, so for an app with 500 or more stored
 * the months before (and including) its oldest stored review are unknown.
 */
export async function monthlyReviews(db: Db, subject: string, country: string, appIds?: string[], months = 24): Promise<MonthlyReviews> {
  const labels = lastMonths(months);
  const result = await rows(
    db,
    `WITH w AS (
       SELECT app_id, origin FROM parallax.watched_app WHERE subject = $1 AND source = $2 AND country = $3
         AND (active OR origin = 'own') AND ($5::text[] IS NULL OR app_id::text = ANY($5::text[]))
     ), cover AS (
       SELECT app_id, count(*) AS n, min(published_at) AS oldest FROM parallax.app_review
       WHERE source = $2 AND country = $3 AND app_id IN (SELECT app_id FROM w) GROUP BY app_id
     )
     SELECT w.app_id::text AS app_id, w.origin,
       (SELECT name FROM parallax.app_snapshot s WHERE s.source = $2 AND s.country = $3 AND s.app_id = w.app_id ORDER BY observed_on DESC LIMIT 1) AS name,
       (SELECT icon_url FROM parallax.app_snapshot s WHERE s.source = $2 AND s.country = $3 AND s.app_id = w.app_id ORDER BY observed_on DESC LIMIT 1) AS icon_url,
       CASE WHEN c.n >= 500 THEN to_char(date_trunc('month', c.oldest), 'YYYY-MM') END AS unknown_through,
       to_char(r.published_at, 'YYYY-MM') AS month, r.rating, count(r.*)::int AS n
     FROM w LEFT JOIN cover c USING (app_id)
     LEFT JOIN parallax.app_review r ON r.source = $2 AND r.country = $3 AND r.app_id = w.app_id
       AND r.published_at >= date_trunc('month', now()) - make_interval(months => $4::int - 1)
     GROUP BY w.app_id, w.origin, c.n, c.oldest, month, r.rating`,
    subject,
    SOURCE,
    country,
    months,
    appIds ?? null
  );
  const byApp = new Map<string, MonthlyReviews["apps"][number] & { unknownThrough: string | null }>();
  for (const r of result) {
    const id = String(r.app_id);
    if (!byApp.has(id)) {
      const unknownThrough = (r.unknown_through as string | null) ?? null;
      const empty = () => labels.map((m) => (unknownThrough && m <= unknownThrough ? null : 0));
      byApp.set(id, {
        appId: id,
        name: String(r.name ?? id),
        iconUrl: str(r.icon_url),
        own: r.origin === "own",
        unknownThrough,
        total: empty(),
        average: labels.map(() => null),
        stars: { 1: empty(), 2: empty(), 3: empty(), 4: empty(), 5: empty() },
      });
    }
    const app = byApp.get(id)!;
    const i = labels.indexOf(String(r.month));
    if (i < 0 || r.rating === null || app.total[i] === null) continue;
    const star = Number(r.rating) as 1 | 2 | 3 | 4 | 5;
    app.stars[star][i] = (app.stars[star][i] ?? 0) + Number(r.n);
    app.total[i] = (app.total[i] ?? 0) + Number(r.n);
  }
  for (const app of byApp.values()) {
    app.average = labels.map((_, i) => {
      const total = app.total[i];
      if (!total) return null;
      return ([1, 2, 3, 4, 5] as const).reduce((sum, s) => sum + s * (app.stars[s][i] ?? 0), 0) / total;
    });
  }
  const apps = [...byApp.values()].map((app) => {
    const { unknownThrough, ...rest } = app;
    void unknownThrough;
    return rest;
  });
  return { months: labels, apps };
}

/** When each version first shows up: its release date if we saw it, else its first review. */
export async function releases(db: Db, country: string, appId: string, since: string): Promise<{ version: string; at: Date }[]> {
  const result = await rows(
    db,
    `SELECT version, min(at) AS at FROM (
       SELECT version, coalesce(released_at, first_seen) AS at FROM parallax.app_version
         WHERE source = $1 AND country = $2 AND app_id = $3::bigint
       UNION ALL
       SELECT version, min(published_at) FROM parallax.app_review
         WHERE source = $1 AND country = $2 AND app_id = $3::bigint AND version IS NOT NULL GROUP BY version
     ) v GROUP BY version HAVING min(at) >= $4::date ORDER BY 2`,
    SOURCE,
    country,
    appId,
    since
  );
  return result.map((r) => ({ version: String(r.version), at: r.at as Date }));
}

/** Apps someone stopped following in a country: no longer collected there, their history kept. */
export async function stoppedApps(db: Db, subject: string, country: string): Promise<{ appId: string; name: string; iconUrl: string | null }[]> {
  const result = await rows(
    db,
    `SELECT w.app_id::text AS app_id,
       (SELECT name FROM parallax.app_snapshot s WHERE s.source = $2 AND s.country = $3 AND s.app_id = w.app_id ORDER BY observed_on DESC LIMIT 1) AS name,
       (SELECT icon_url FROM parallax.app_snapshot s WHERE s.source = $2 AND s.country = $3 AND s.app_id = w.app_id ORDER BY observed_on DESC LIMIT 1) AS icon_url
     FROM parallax.watched_app w WHERE w.subject = $1 AND w.source = $2 AND w.country = $3 AND NOT w.active ORDER BY name`,
    subject,
    SOURCE,
    country
  );
  return result.map((r) => ({ appId: String(r.app_id), name: String(r.name ?? r.app_id), iconUrl: str(r.icon_url) }));
}
