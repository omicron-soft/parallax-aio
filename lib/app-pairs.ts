import type { PrismaClient } from "@prisma/client";

/**
 * One app in two stores. Its App Store ID and Google Play package are different keys;
 * a person confirms that they are the same app (parallax.app_pair). Our own app is paired
 * by the project settings. Suggestions come from names and developers we have collected.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

export type Pair = { appStoreId: string; playPackage: string; own: boolean };

async function ready(db: Db): Promise<boolean> {
  const [r] = await rows(db, `SELECT to_regclass('parallax.app_pair') IS NOT NULL AS ready`);
  return Boolean(r?.ready);
}

/** The pair an app belongs to in a project, by either key; null when it has none. */
export async function pairOf(db: Db, subject: string, key: { appStoreId?: string; playPackage?: string }): Promise<Pair | null> {
  const [own] = await rows(db, `SELECT app_store_id::text AS a, play_package AS p FROM parallax.subject WHERE id = $1`, subject);
  if (own?.a && own?.p && (String(own.a) === key.appStoreId || String(own.p) === key.playPackage)) {
    return { appStoreId: String(own.a), playPackage: String(own.p), own: true };
  }
  if (!(await ready(db))) return null;
  const [r] = await rows(
    db,
    `SELECT app_store_id::text AS a, play_package AS p FROM parallax.app_pair
     WHERE subject = $1 AND (app_store_id::text = $2 OR play_package = $3)`,
    subject,
    key.appStoreId ?? null,
    key.playPackage ?? null
  );
  return r ? { appStoreId: String(r.a), playPackage: String(r.p), own: false } : null;
}

/** Confirms a pair; an app already paired with another one is moved to the new pair. */
export async function linkPair(db: Db, subject: string, appStoreId: string, playPackage: string): Promise<void> {
  await db.$executeRawUnsafe(`DELETE FROM parallax.app_pair WHERE subject = $1 AND (app_store_id = $2::bigint OR play_package = $3)`, subject, appStoreId, playPackage);
  await db.$executeRawUnsafe(`INSERT INTO parallax.app_pair (subject, app_store_id, play_package) VALUES ($1, $2::bigint, $3)`, subject, appStoreId, playPackage);
}

export async function unlinkPair(db: Db, subject: string, appStoreId: string): Promise<void> {
  await db.$executeRawUnsafe(`DELETE FROM parallax.app_pair WHERE subject = $1 AND app_store_id = $2::bigint`, subject, appStoreId);
}

const LEGAL = /\b(inc|llc|ltd|limited|gmbh|ag|sa|sp z o o|s a|bv|oy|ab|co|corp|corporation|company)\b/g;

/** A name as two stores would both write it: lower case, no accents or punctuation, the part before ":" or " - ". */
export function nameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/\s[-–—|:]\s|:\s|:/)[0]
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function developerKey(name: string | null): string {
  return name ? nameKey(name).replace(LEGAL, " ").replace(/\s+/g, " ").trim() : "";
}

/** How likely two listings are the same app, 0–1: their names, and their developers when both are known. */
export function sameAppScore(a: { name: string; developer: string | null }, b: { name: string; developer: string | null }): number {
  const x = nameKey(a.name);
  const y = nameKey(b.name);
  if (!x || !y) return 0;
  const words = (s: string) => new Set(s.split(" ").filter((w) => w.length > 1));
  const wx = words(x);
  const wy = words(y);
  const shared = [...wx].filter((w) => wy.has(w)).length;
  const name = x === y ? 1 : shared / Math.max(1, new Set([...wx, ...wy]).size);
  const dx = developerKey(a.developer);
  const dy = developerKey(b.developer);
  if (!dx || !dy) return name * 0.8;
  const dev = dx === dy || dx.includes(dy) || dy.includes(dx) ? 1 : 0;
  return name * 0.7 + dev * 0.3;
}

export type Suggestion = { key: string; name: string; developer: string | null; icon: string | null; score: number };

/** Google Play apps we have seen that may be this App Store app, best first. */
export async function suggestPlay(db: Db, app: { name: string; developer: string | null }, limit = 3): Promise<Suggestion[]> {
  const candidates = await rows(
    db,
    `SELECT DISTINCT ON (package) package AS key, name, developer, icon FROM (
       SELECT s.package, s.name, s.developer, s.icon_url AS icon, 0 AS pref FROM parallax.play_snapshot s
       UNION ALL
       SELECT p.package, p.name, NULL, (SELECT i.icon_url FROM parallax.app_icon i WHERE i.store = 'google-play' AND i.app = p.package), 1
       FROM parallax.play_search_position p WHERE p.name IS NOT NULL
     ) c ORDER BY package, pref`
  );
  return rank(candidates, app, limit);
}

/** App Store apps we have seen that may be this Google Play app, best first. */
export async function suggestAppStore(db: Db, app: { name: string; developer: string | null }, limit = 3): Promise<Suggestion[]> {
  const candidates = await rows(
    db,
    `SELECT DISTINCT ON (app_id) app_id::text AS key, name, developer, icon FROM (
       SELECT s.app_id, s.name, s.seller AS developer, s.icon_url AS icon, 0 AS pref FROM parallax.app_snapshot s
       UNION ALL
       SELECT p.app_id, p.name, NULL, (SELECT i.icon_url FROM parallax.app_icon i WHERE i.store = 'app-store' AND i.app = p.app_id::text), 1
       FROM parallax.store_position p
     ) c ORDER BY app_id, pref`
  );
  return rank(candidates, app, limit);
}

function rank(candidates: Record<string, unknown>[], app: { name: string; developer: string | null }, limit: number): Suggestion[] {
  return candidates
    .map((c) => {
      const s = { key: String(c.key), name: String(c.name), developer: (c.developer as string | null) ?? null, icon: (c.icon as string | null) ?? null };
      return { ...s, score: sameAppScore(app, s) };
    })
    .filter((s) => s.score >= 0.5)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export type SideSummary = { name: string; icon: string | null; rating: number | null; ratings: number | null; ratingsNote: string };

/** The Google Play side of a pair in a country: its latest snapshot, or what a search showed. */
export async function playSummary(db: Db, pkg: string, country: string): Promise<SideSummary> {
  const [s] = await rows(
    db,
    `SELECT name, icon_url, score, ratings FROM parallax.play_snapshot WHERE package = $1 ORDER BY country = $2 DESC, observed_on DESC LIMIT 1`,
    pkg,
    country
  );
  if (s) return { name: String(s.name), icon: (s.icon_url as string | null) ?? null, rating: s.score === null ? null : Number(s.score), ratings: s.ratings === null ? null : Number(s.ratings), ratingsNote: "ratings worldwide" };
  const [p] = await rows(
    db,
    `SELECT p.name, p.rating, (SELECT icon_url FROM parallax.app_icon WHERE store = 'google-play' AND app = $1) AS icon
     FROM parallax.play_search_position p WHERE p.package = $1 AND p.name IS NOT NULL LIMIT 1`,
    pkg
  );
  return { name: p ? String(p.name) : pkg, icon: (p?.icon as string | null) ?? null, rating: p?.rating == null ? null : Number(p.rating), ratings: null, ratingsNote: "ratings worldwide" };
}

/** The App Store side of a pair in a country: its latest snapshot, or what a search showed. */
export async function appStoreSummary(db: Db, appId: string, country: string): Promise<SideSummary> {
  const [s] = await rows(
    db,
    `SELECT name, icon_url, rating, rating_count FROM parallax.app_snapshot WHERE app_id = $1::bigint ORDER BY country = $2 DESC, observed_on DESC LIMIT 1`,
    appId,
    country
  );
  if (s) return { name: String(s.name), icon: (s.icon_url as string | null) ?? null, rating: s.rating === null ? null : Number(s.rating), ratings: s.rating_count === null ? null : Number(s.rating_count), ratingsNote: "ratings in this store" };
  const [p] = await rows(
    db,
    `SELECT p.name, p.rating, p.rating_count, (SELECT icon_url FROM parallax.app_icon WHERE store = 'app-store' AND app = $1) AS icon
     FROM parallax.store_position p WHERE p.app_id = $1::bigint LIMIT 1`,
    appId
  );
  return {
    name: p ? String(p.name) : `App ${appId}`,
    icon: (p?.icon as string | null) ?? null,
    rating: p?.rating == null ? null : Number(p.rating),
    ratings: p?.rating_count == null ? null : Number(p.rating_count),
    ratingsNote: "ratings in this store",
  };
}
