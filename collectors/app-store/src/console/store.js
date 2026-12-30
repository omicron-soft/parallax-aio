// Writing console figures and reviews. Shared by App Store Connect and Google Play.
import { transaction } from '../db.js';

/** Sums rows that share day, country, source and metric. */
export function aggregate(rows) {
  const out = new Map();
  for (const r of rows) {
    if (!r.value) continue;
    const key = [r.day, r.country, r.source ?? '', r.metric].join('\t');
    const prev = out.get(key);
    if (prev) prev.value += r.value;
    else out.set(key, { day: r.day, country: r.country, source: r.source ?? '', metric: r.metric, value: r.value });
  }
  return [...out.values()];
}

/**
 * Saves one report: for every day it covers, the report's metrics are replaced, never added to,
 * so a restated day is not counted twice. `metrics` are the metrics this report kind carries.
 */
export async function saveReport(db, { store, app, report, metrics, rows, at }) {
  const days = [...new Set(rows.map((r) => r.day))];
  if (!days.length) return 0;
  const values = aggregate(rows);
  await transaction(db, async () => {
    await db.query(
      `DELETE FROM parallax.console_metric WHERE store = $1 AND app = $2 AND day = ANY($3::date[]) AND metric = ANY($4::text[])`,
      [store, app, days, metrics]);
    for (const v of values) {
      await db.query(
        `INSERT INTO parallax.console_metric (store, app, day, country, source, metric, value, report, fetched_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [store, app, v.day, v.country, v.source, v.metric, v.value, report, at]);
    }
  });
  return values.length;
}

/** The version of a file read before, or null. */
export async function fileVersion(db, store, app, file) {
  const { rows } = await db.query('SELECT version FROM parallax.console_file WHERE store = $1 AND app = $2 AND file = $3', [store, app, file]);
  return rows[0]?.version ?? null;
}

export async function markFile(db, store, app, file, version, at) {
  await db.query(
    `INSERT INTO parallax.console_file (store, app, file, version, read_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (store, app, file) DO UPDATE SET version = excluded.version, read_at = excluded.read_at`,
    [store, app, file, version, at]);
}

/** Adds a review or updates it when its author changed it. True when the review was new. */
export async function saveReview(db, store, app, r, at) {
  const { rows } = await db.query(
    `INSERT INTO parallax.console_review (store, app, review_id, country, language, rating, title, body, version,
       author_hash, published_at, first_seen)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     ON CONFLICT (store, app, review_id) DO UPDATE SET rating = excluded.rating, title = excluded.title,
       body = excluded.body, version = excluded.version, published_at = excluded.published_at
     RETURNING (xmax = 0) AS inserted`,
    [store, app, r.id, r.country ?? null, r.language ?? null, r.rating, r.title ?? null, r.body ?? null, r.version ?? null,
      r.author ?? null, r.published, at]);
  return rows[0]?.inserted === true;
}
