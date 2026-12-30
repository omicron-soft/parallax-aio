import type { PrismaClient } from "@prisma/client";

/**
 * Google Play apps a project follows (parallax.play_app) and what the collector
 * keeps from their public store pages: daily snapshots and updates.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export async function playReady(db: Db): Promise<boolean> {
  const [r] = await rows(db, `SELECT to_regclass('parallax.play_app') IS NOT NULL AS ready`);
  return Boolean(r?.ready);
}

/** A package name from a Play link (…/details?id=com.example.app) or the name alone; null otherwise. */
export function parsePackage(input: string): string | null {
  const text = input.trim();
  const pkg = text.match(/[?&]id=([\w.]+)/)?.[1] ?? text;
  return /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(pkg) ? pkg : null;
}

export type PlayApp = {
  package: string;
  origin: "own" | "manual";
  name: string | null;
  developer: string | null;
  iconUrl: string | null;
  url: string | null;
  score: number | null;
  ratings: number | null;
  ratings7: number | null;
  ratings30: number | null;
  installs: string | null;
  version: string | null;
  updatedAt: Date | null;
  observedOn: string | null;
  history: { day: string; ratings: number | null }[];
};

export async function playApps(db: Db, subject: string, country: string): Promise<PlayApp[]> {
  const result = await rows(
    db,
    `WITH w AS (SELECT package, origin FROM parallax.play_app WHERE subject = $1 AND country = $2 AND active),
     latest AS (SELECT DISTINCT ON (s.package) s.* FROM parallax.play_snapshot s JOIN w USING (package) WHERE s.country = $2 ORDER BY s.package, s.observed_on DESC)
     SELECT w.package, w.origin, l.name, l.developer, l.icon_url, l.url, l.score, l.ratings, l.installs, l.version, l.updated_at, l.observed_on::text AS observed_on,
       l.ratings - (SELECT ratings FROM parallax.play_snapshot o WHERE o.country = $2 AND o.package = w.package AND o.observed_on <= l.observed_on - 7 ORDER BY o.observed_on DESC LIMIT 1) AS ratings7,
       l.ratings - (SELECT ratings FROM parallax.play_snapshot o WHERE o.country = $2 AND o.package = w.package AND o.observed_on <= l.observed_on - 30 ORDER BY o.observed_on DESC LIMIT 1) AS ratings30,
       (SELECT coalesce(json_agg(json_build_object('day', h.observed_on::text, 'ratings', h.ratings) ORDER BY h.observed_on), '[]')
          FROM parallax.play_snapshot h WHERE h.country = $2 AND h.package = w.package AND h.observed_on > now() - interval '120 days') AS history
     FROM w LEFT JOIN latest l USING (package)
     ORDER BY w.origin = 'own' DESC, l.ratings DESC NULLS LAST`,
    subject,
    country
  );
  return result.map((r) => ({
    package: String(r.package),
    origin: r.origin as PlayApp["origin"],
    name: str(r.name),
    developer: str(r.developer),
    iconUrl: str(r.icon_url),
    url: str(r.url),
    score: num(r.score),
    ratings: num(r.ratings),
    ratings7: num(r.ratings7),
    ratings30: num(r.ratings30),
    installs: str(r.installs),
    version: str(r.version),
    updatedAt: (r.updated_at as Date | null) ?? null,
    observedOn: str(r.observed_on),
    history: ((r.history as { day: string; ratings: number | null }[]) ?? []).map((h) => ({ day: h.day, ratings: num(h.ratings) })),
  }));
}

export type PlayUpdate = { package: string; name: string; iconUrl: string | null; version: string | null; updatedAt: Date; notes: string | null };

export async function playUpdates(db: Db, subject: string, country: string, days = 30): Promise<PlayUpdate[]> {
  const result = await rows(
    db,
    `SELECT u.package, u.version, u.updated_at, u.recent_changes,
       (SELECT name FROM parallax.play_snapshot s WHERE s.country = u.country AND s.package = u.package ORDER BY observed_on DESC LIMIT 1) AS name,
       (SELECT icon_url FROM parallax.play_snapshot s WHERE s.country = u.country AND s.package = u.package ORDER BY observed_on DESC LIMIT 1) AS icon_url
     FROM parallax.play_update u
     JOIN parallax.play_app w ON w.subject = $1 AND w.country = u.country AND w.package = u.package AND w.active
     WHERE u.country = $2 AND u.updated_at > now() - make_interval(days => $3::int)
     ORDER BY u.updated_at DESC LIMIT 30`,
    subject,
    country,
    days
  );
  return result.map((r) => ({
    package: String(r.package),
    name: String(r.name ?? r.package),
    iconUrl: str(r.icon_url),
    version: str(r.version),
    updatedAt: r.updated_at as Date,
    notes: str(r.recent_changes),
  }));
}

export async function followPlayApp(db: Db, subject: string, countries: string[], pkg: string): Promise<void> {
  for (const country of countries) {
    await db.$executeRawUnsafe(
      `INSERT INTO parallax.play_app (subject, country, package, origin) VALUES ($1, $2, $3, 'manual')
       ON CONFLICT (subject, country, package) DO UPDATE SET active = true`,
      subject,
      country,
      pkg
    );
  }
}

export async function unfollowPlayApp(db: Db, subject: string, country: string, pkg: string): Promise<void> {
  await db.$executeRawUnsafe(
    `UPDATE parallax.play_app SET active = false WHERE subject = $1 AND country = $2 AND package = $3 AND origin <> 'own'`,
    subject,
    country,
    pkg
  );
}

/** Packages someone stopped following in a country; their snapshots stay. */
export async function stoppedPlayApps(db: Db, subject: string, country: string): Promise<{ package: string; name: string; iconUrl: string | null }[]> {
  const result = await rows(
    db,
    `SELECT w.package,
       (SELECT name FROM parallax.play_snapshot s WHERE s.country = $2 AND s.package = w.package ORDER BY observed_on DESC LIMIT 1) AS name,
       (SELECT icon_url FROM parallax.play_snapshot s WHERE s.country = $2 AND s.package = w.package ORDER BY observed_on DESC LIMIT 1) AS icon_url
     FROM parallax.play_app w WHERE w.subject = $1 AND w.country = $2 AND NOT w.active ORDER BY name`,
    subject,
    country
  );
  return result.map((r) => ({ package: String(r.package), name: String(r.name ?? r.package), iconUrl: str(r.icon_url) }));
}
