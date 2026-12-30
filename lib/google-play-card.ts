import type { PrismaClient } from "@prisma/client";
// The page parser the collector uses: one copy of the field paths (google-play-scraper, MIT).
import { parseBlocks, playUrl, readApp } from "@/collectors/app-store/src/google-play.js";

/**
 * One Google Play app in one country, for its card: what the collector kept (daily
 * snapshots, updates, search positions) or, for an app nobody follows, its public page
 * read live (allowed by robots.txt), with nothing kept.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}
const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export type PlaySnapshot = {
  name: string;
  developer: string | null;
  iconUrl: string | null;
  url: string | null;
  /** This country's rating; empty where too few people rated. */
  score: number | null;
  /** Ratings worldwide: Google Play does not split them by country. */
  ratings: number | null;
  installs: string | null;
  version: string | null;
  updatedAt: Date | null;
  recentChanges: string | null;
  screenshots: string[];
  observedOn: string;
};

export type PlayCard = {
  followed: { origin: string; active: boolean } | null;
  snapshot: PlaySnapshot | null;
  history: { day: string; ratings: number | null; score: number | null }[];
  updates: { updatedAt: Date; version: string | null; notes: string | null }[];
  positions: { term: string; position: number; results: number }[];
};

export async function playCard(db: Db, subject: string, country: string, pkg: string): Promise<PlayCard> {
  const [followed] = await rows(db, `SELECT origin, active FROM parallax.play_app WHERE subject = $1 AND country = $2 AND package = $3`, subject, country, pkg);
  const history = await rows(
    db,
    `SELECT observed_on::text AS day, ratings, score, name, developer, icon_url, url, installs, version, updated_at, recent_changes, screenshots
     FROM parallax.play_snapshot WHERE country = $1 AND package = $2 ORDER BY observed_on`,
    country,
    pkg
  );
  const updates = await rows(
    db,
    `SELECT updated_at, version, recent_changes FROM parallax.play_update WHERE country = $1 AND package = $2 ORDER BY updated_at DESC LIMIT 50`,
    country,
    pkg
  );
  const [ready] = await rows(db, `SELECT to_regclass('parallax.play_search') IS NOT NULL AS ready`);
  const positions = ready?.ready
    ? await rows(
        db,
        `SELECT s.term, min(p.position) AS position, max(s.result_count) AS results FROM parallax.play_search_age s
         JOIN parallax.play_search_position p ON p.search_id = s.id AND p.package = $3
         WHERE s.subject = $1 AND s.country = $2 AND s.age = 1
           AND s.term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)
         GROUP BY s.term ORDER BY 2`,
        subject,
        country,
        pkg
      )
    : [];
  const last = history.at(-1);
  return {
    followed: followed ? { origin: String(followed.origin), active: Boolean(followed.active) } : null,
    snapshot: last
      ? {
          name: String(last.name),
          developer: str(last.developer),
          iconUrl: str(last.icon_url),
          url: str(last.url),
          score: num(last.score),
          ratings: num(last.ratings),
          installs: str(last.installs),
          version: str(last.version),
          updatedAt: (last.updated_at as Date | null) ?? null,
          recentChanges: str(last.recent_changes),
          screenshots: (last.screenshots as string[] | null) ?? [],
          observedOn: String(last.day),
        }
      : null,
    history: history.map((h) => ({ day: String(h.day), ratings: num(h.ratings), score: num(h.score) })),
    updates: updates.map((u) => ({ updatedAt: u.updated_at as Date, version: str(u.version), notes: str(u.recent_changes) })),
    positions: positions.map((p) => ({ term: String(p.term), position: Number(p.position), results: Number(p.results) })),
  };
}

/** The public app page read now; null where Google Play has no such app in that country. */
export async function playLive(pkg: string, country: string, fetchImpl: typeof fetch = fetch, today = new Date()): Promise<PlaySnapshot | null> {
  const url = playUrl(pkg, country);
  // The page language comes with the URL (playUrl sets hl per country); the header says the same.
  const hl = url.searchParams.get("hl");
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15_000), headers: hl ? { "Accept-Language": hl } : {} });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Google Play answered ${response.status}`);
  const app = readApp(parseBlocks(await response.text())) as Record<string, unknown> | null;
  if (!app) return null;
  return {
    name: String(app.name),
    developer: str(app.developer),
    iconUrl: str(app.iconUrl),
    url: String(url),
    score: num(app.score),
    ratings: num(app.ratings),
    installs: str(app.installs),
    version: str(app.version),
    updatedAt: app.updatedAt ? new Date(String(app.updatedAt)) : null,
    recentChanges: str(app.recentChanges),
    screenshots: (app.screenshots as string[] | undefined) ?? [],
    observedOn: today.toISOString().slice(0, 10),
  };
}

/** The icon kept from a search that showed the app, for when its own page gives none. */
export async function keptIcon(db: Db, pkg: string): Promise<string | null> {
  const [ready] = await rows(db, `SELECT to_regclass('parallax.app_icon') IS NOT NULL AS ready`);
  if (!ready?.ready) return null;
  const [r] = await rows(db, `SELECT icon_url FROM parallax.app_icon WHERE store = 'google-play' AND app = $1`, pkg);
  return (r?.icon_url as string | null) ?? null;
}
