import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { SOURCE } from './app-store.js';

const REVIEW_PAGES = 10; // Apple's feed serves at most 10 pages of 50 reviews
const LOOKUP_CHUNK = 100;

/** Requests one at a time, with a pause between them: Apple allows about 20 calls a minute. */
export function throttle(fetchImpl, pauseMs) {
  let last = 0;
  return async (url) => {
    const wait = last + pauseMs - Date.now();
    if (last && wait > 0) await sleep(wait);
    last = Date.now();
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url.pathname}`);
    return response.json();
  };
}

/**
 * The watch list per country: our own app, apps added by hand, and the apps that
 * are most often in the top 10 of our queries (config.competitors.autoPerCountry).
 * An auto app that drops out stays in the table but is no longer active.
 */
export async function syncWatchlist(db, config) {
  const subject = config.subject;
  const perCountry = config.competitors?.autoPerCountry ?? 10;
  const countries = [...new Set(config.queries.flatMap((q) => q.countries ?? config.countries))];
  for (const country of countries) {
    const { rows } = await db.query(
      `SELECT p.app_id FROM parallax.search_age s
       JOIN parallax.store_position p ON p.search_id = s.id AND p.position <= 10
       WHERE s.subject = $1 AND s.source = $2 AND s.country = $3 AND s.age = 1
         AND p.app_id IS DISTINCT FROM $5::bigint
         -- Removed and exploratory queries do not pick competitors: exploring a market should not change who we follow.
         AND s.term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active AND importance <> 'exploratory')
       GROUP BY p.app_id ORDER BY count(DISTINCT s.id) DESC, avg(p.position) LIMIT $4`,
      [subject, SOURCE, country, perCountry, config.ownAppId ?? null]);
    const auto = rows.map((r) => String(r.app_id));
    await db.query(
      `UPDATE parallax.watched_app SET active = (app_id::text = ANY($4::text[]))
       WHERE subject = $1 AND source = $2 AND country = $3 AND origin = 'auto'`,
      [subject, SOURCE, country, auto]);
    for (const appId of auto) await watch(db, subject, country, appId, 'auto');
    for (const m of config.competitors?.manual ?? []) {
      if (!m.countries || m.countries.includes(country)) await watch(db, subject, country, m.appId, 'manual');
    }
    if (config.ownAppId) await watch(db, subject, country, config.ownAppId, 'own');
  }
}

async function watch(db, subject, country, appId, origin) {
  await db.query(
    `INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (subject, source, country, app_id) DO UPDATE SET
       -- An app someone stopped watching by hand stays stopped, even if it is in the top again.
       active = NOT (parallax.watched_app.origin = 'manual' AND NOT parallax.watched_app.active AND excluded.origin = 'auto'),
       origin = CASE WHEN parallax.watched_app.origin = 'auto' THEN excluded.origin ELSE parallax.watched_app.origin END`,
    [subject, SOURCE, country, appId, origin]);
}

/** Followed apps by country; with onlyNew, only the ones without any snapshot yet (just followed). */
async function watched(db, subject, onlyNew = false) {
  const { rows } = await db.query(
    `SELECT country, array_agg(app_id::text ORDER BY app_id) AS ids FROM parallax.watched_app w
     WHERE subject = $1 AND source = $2 AND active
       AND (NOT $3::boolean OR NOT EXISTS (SELECT 1 FROM parallax.app_snapshot s
         WHERE s.source = w.source AND s.country = w.country AND s.app_id = w.app_id))
     GROUP BY country ORDER BY country`, [subject, SOURCE, onlyNew]);
  return rows.map((r) => ({ country: r.country, ids: r.ids }));
}

/** One snapshot a day per watched app and country, and every new version with its notes. */
export async function collectDetails(db, config, get, { now = () => new Date(), log = () => {}, onlyNew = false } = {}) {
  const day = now().toISOString().slice(0, 10);
  const summary = { snapshots: 0, versions: 0, failed: 0 };
  for (const { country, ids } of await watched(db, config.subject, onlyNew)) {
    for (let i = 0; i < ids.length; i += LOOKUP_CHUNK) {
      const chunk = ids.slice(i, i + LOOKUP_CHUNK);
      const url = new URL('https://itunes.apple.com/lookup');
      url.search = new URLSearchParams({ id: chunk.join(','), country, entity: 'software' }).toString();
      let apps;
      try {
        apps = (await get(url)).results ?? [];
      } catch (error) {
        summary.failed++;
        log(`lookup ${country}: ${error.message}`);
        continue;
      }
      const at = now().toISOString();
      for (const app of apps.filter((a) => a.trackId)) {
        const snap = await db.query(
          `INSERT INTO parallax.app_snapshot (source, country, app_id, observed_on, observed_at, name, seller, icon_url,
             url, price, version, version_date, rating, rating_count, screenshots)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           ON CONFLICT (source, country, app_id, observed_on) DO NOTHING RETURNING 1`,
          [SOURCE, country, app.trackId, day, at, app.trackName, app.sellerName ?? null, app.artworkUrl100 ?? null,
            app.trackViewUrl ?? null, app.formattedPrice ?? null, app.version ?? null, app.currentVersionReleaseDate ?? null,
            app.averageUserRating?.toFixed(3) ?? null, app.userRatingCount ?? null,
            JSON.stringify([...(app.screenshotUrls ?? []), ...(app.ipadScreenshotUrls ?? [])])]);
        summary.snapshots += snap.rows.length;
        if (app.version) {
          const ver = await db.query(
            `INSERT INTO parallax.app_version (source, country, app_id, version, released_at, release_notes, first_seen)
             VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING RETURNING 1`,
            [SOURCE, country, app.trackId, app.version, app.currentVersionReleaseDate ?? null, app.releaseNotes ?? null, at]);
          summary.versions += ver.rows.length;
        }
      }
      log(`lookup ${country}: ${apps.length} apps`);
    }
  }
  return summary;
}

export function authorHash(name, salt = process.env.PARALLAX_REVIEW_SALT ?? 'parallax') {
  return name ? createHash('sha256').update(`${salt}:${name}`).digest('hex').slice(0, 16) : null;
}

function parseReview(entry) {
  const id = entry?.id?.label;
  const rating = Number(entry?.['im:rating']?.label);
  if (!id || !(rating >= 1 && rating <= 5)) return null;
  return {
    id: String(id),
    rating,
    title: entry.title?.label ?? null,
    body: entry.content?.label ?? null,
    version: entry['im:version']?.label ?? null,
    author: authorHash(entry.author?.name?.label),
    published: entry.updated?.label,
  };
}

/** New reviews from Apple's public feed, newest first, until a page holds one we already have. */
export async function collectReviews(db, config, get, { now = () => new Date(), log = () => {}, onlyNew = false } = {}) {
  const summary = { reviews: 0, failed: 0 };
  for (const { country, ids } of await watched(db, config.subject, onlyNew)) {
    for (const appId of ids) {
      let added = 0;
      for (let page = 1; page <= REVIEW_PAGES; page++) {
        const url = new URL(`https://itunes.apple.com/${country}/rss/customerreviews/page=${page}/id=${appId}/sortby=mostrecent/json`);
        let entries;
        try {
          const feed = (await get(url)).feed ?? {};
          entries = Array.isArray(feed.entry) ? feed.entry : feed.entry ? [feed.entry] : [];
        } catch (error) {
          // Apple answers an error past the last page; only the first page failing counts.
          if (page === 1) {
            summary.failed++;
            log(`reviews ${country} ${appId}: ${error.message}`);
          }
          break;
        }
        const reviews = entries.map(parseReview).filter(Boolean);
        if (!reviews.length) break;
        let known = false;
        for (const r of reviews) {
          const res = await db.query(
            `INSERT INTO parallax.app_review (source, country, app_id, review_id, rating, title, body, version,
               author_hash, published_at, first_seen)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT DO NOTHING RETURNING 1`,
            [SOURCE, country, appId, r.id, r.rating, r.title, r.body, r.version, r.author, r.published, now().toISOString()]);
          if (res.rows.length) added++;
          else known = true;
        }
        if (known || reviews.length < 50) break;
      }
      summary.reviews += added;
    }
    log(`reviews ${country}: done`);
  }
  return summary;
}
