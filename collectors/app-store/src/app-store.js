import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { transaction } from './db.js';

export const SOURCE = 'apple-search-api';
const LISTING_DEPTH = 10;

export async function fetchSearch(term, country, fetchImpl = fetch) {
  const url = new URL('https://itunes.apple.com/search');
  url.search = new URLSearchParams({ term, country, entity: 'software', limit: '200' });
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await response.json();
  if (!Array.isArray(body.results)) throw new Error('Response has no results array');
  return body.results;
}

export function planSearches(config) {
  return config.queries.flatMap(({ term, countries }) =>
    (countries ?? config.countries).map((country) => ({ term, country })));
}

// Apple documents about 20 calls a minute, so the default pause stays below that.
export async function collect(db, config, options = {}) {
  const { fetchImpl = fetch, now = () => new Date(), pauseMs = 3500, log = () => {} } = options;
  const day = now().toISOString().slice(0, 10);
  const summary = { ok: 0, failed: 0, skipped: 0 };
  await saveOwnApp(db, config);
  let requested = false;

  for (const { term, country } of planSearches(config)) {
    const key = [config.subject, SOURCE, country, term, day];
    const done = await db.query(
      `SELECT 1 FROM parallax.store_search WHERE subject = $1 AND source = $2 AND country = $3
       AND term = $4 AND observed_on = $5 AND status = 'ok'`, key);
    if (done.rows.length) {
      summary.skipped++;
      continue;
    }
    if (requested) await sleep(pauseMs);
    requested = true;

    let apps = null;
    let failure = null;
    try {
      apps = await fetchSearch(term, country, fetchImpl);
    } catch (error) {
      failure = error.message;
    }
    await transaction(db, () => store(db, key, now().toISOString(), apps, failure));
    summary[apps ? 'ok' : 'failed']++;
    log(`${country} "${term}": ${apps ? `${apps.length} results` : `failed, ${failure}`}`);
  }
  return summary;
}

async function saveOwnApp(db, { subject, ownAppId }) {
  if (ownAppId) {
    await db.query(
      `INSERT INTO parallax.own_app VALUES ($1, $2, $3)
       ON CONFLICT (subject, source) DO UPDATE SET app_id = excluded.app_id`,
      [subject, SOURCE, ownAppId]);
  } else {
    await db.query('DELETE FROM parallax.own_app WHERE subject = $1 AND source = $2', [subject, SOURCE]);
  }
}

async function store(db, key, at, apps, failure) {
  const { rows } = await db.query(
    `INSERT INTO parallax.store_search
       (subject, source, country, term, observed_on, observed_at, status, result_count, error)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (subject, source, country, term, observed_on) DO UPDATE SET
       observed_at = excluded.observed_at, status = excluded.status,
       result_count = excluded.result_count, error = excluded.error
     RETURNING id`,
    [...key, at, apps ? 'ok' : 'failed', apps ? apps.length : null, failure]);
  for (const [index, app] of (apps ?? []).entries()) {
    await db.query(
      'INSERT INTO parallax.store_position VALUES ($1, $2, $3, $4, $5, $6)',
      [rows[0].id, index + 1, app.trackId, app.trackName,
        app.averageUserRating?.toFixed(3) ?? null, app.userRatingCount ?? null]);
    if (index < LISTING_DEPTH) await storeListing(db, key[2], at, app);
    await storeIcon(db, 'app-store', String(app.trackId), app.artworkUrl100 ?? app.artworkUrl60, at);
  }
}

/** Keeps the latest icon of an app in a store. */
export async function storeIcon(db, store, app, url, at) {
  if (!url) return;
  await db.query(
    `INSERT INTO parallax.app_icon VALUES ($1, $2, $3, $4)
     ON CONFLICT (store, app) DO UPDATE SET icon_url = excluded.icon_url, seen_at = excluded.seen_at`,
    [store, app, url, at]);
}

async function storeListing(db, country, at, app) {
  const content = [app.trackName, app.sellerName, app.formattedPrice, app.version, app.description]
    .map((value) => value ?? null);
  const hash = createHash('sha256').update(JSON.stringify(content)).digest('hex');
  // While an update spreads, Apple answers with the old and the new listing in turn. Content seen in
  // the last two days is therefore no change, even if another one came in between.
  const { rows } = await db.query(
    `SELECT content_hash, first_seen > $4::timestamptz - interval '2 days' AS recent
     FROM parallax.store_listing
     WHERE source = $1 AND country = $2 AND app_id = $3 ORDER BY id DESC`,
    [SOURCE, country, app.trackId, at]);
  if (rows.some((row, index) => row.content_hash === hash && (index === 0 || row.recent))) return;
  await db.query(
    `INSERT INTO parallax.store_listing
       (source, country, app_id, first_seen, content_hash, name, seller, price, version, description, url)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [SOURCE, country, app.trackId, at, hash, ...content, app.trackViewUrl ?? null]);
}
