import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect } from '../src/app-store.js';
import { openDb } from '../src/db.js';
import { report } from '../src/report.js';

const config = { subject: 's', ownAppId: 2, countries: ['gb'], queries: [{ term: 'x' }] };
const app = (trackId, extra = {}) => ({ trackId, trackName: `App ${trackId}`, averageUserRating: 4.5,
  userRatingCount: 3, version: '1', description: 'text', ...extra });
const answer = (...results) => async () => Response.json({ results });
const on = (day, fetchImpl) => ({ fetchImpl, pauseMs: 0, now: () => new Date(`${day}T10:00:00Z`) });
const count = async (db, table) =>
  Number((await db.query(`SELECT count(*) AS n FROM parallax.${table}`)).rows[0].n);

async function withDb(t) {
  // PARALLAX_TEST_URL runs the same tests on a Postgres server. It empties the tables there.
  const url = process.env.PARALLAX_TEST_URL;
  const db = await openDb(url ? { url } : { dir: 'memory://' });
  if (url) await db.exec('TRUNCATE parallax.store_search, parallax.store_listing, parallax.own_app CASCADE');
  t.after(() => db.close());
  return db;
}

test('a second run on the same day adds nothing', async (t) => {
  const db = await withDb(t);
  await collect(db, config, on('2026-01-01', answer(app(1), app(2))));
  const again = await collect(db, config, on('2026-01-01', () => assert.fail('must not fetch')));
  assert.deepEqual(again, { ok: 0, failed: 0, skipped: 1 });
  assert.equal(await count(db, 'store_position'), 2);
});

test('a failure is recorded without a count and retried', async (t) => {
  const db = await withDb(t);
  const failed = await collect(db, config, on('2026-01-01', async () => new Response('', { status: 503 })));
  assert.equal(failed.failed, 1);
  assert.match(await report(db, config), /no data/);
  await collect(db, config, on('2026-01-01', answer()));
  const { rows } = await db.query('SELECT status, result_count, error FROM parallax.store_search');
  assert.deepEqual(rows, [{ status: 'ok', result_count: 0, error: null }]);
  assert.match(await report(db, config), /not in 0 \| no results/);
});

test('listings are stored only when they change', async (t) => {
  const db = await withDb(t);
  await collect(db, config, on('2026-01-01', answer(app(1))));
  await collect(db, config, on('2026-01-08', answer(app(1, { userRatingCount: 9 }))));
  assert.equal(await count(db, 'store_listing'), 1);
  await collect(db, config, on('2026-01-15', answer(app(1, { description: 'new' }))));
  assert.equal(await count(db, 'store_listing'), 2);
  const { rows } = await db.query('SELECT old_description, description FROM parallax.listing_change');
  assert.deepEqual(rows, [{ old_description: 'text', description: 'new' }]);
});

test('old and new listings in turn count as one change, a later return as another', async (t) => {
  const db = await withDb(t);
  const old = answer(app(1));
  const updated = answer(app(1, { version: '2' }));
  const answers = [old, updated, old, updated];
  const queries = ['a', 'b', 'c', 'd'].map((term) => ({ term }));
  await collect(db, { ...config, queries }, on('2026-01-01', (...args) => answers.shift()(...args)));
  assert.equal(await count(db, 'store_listing'), 2);
  await collect(db, config, on('2026-01-08', old));
  assert.equal(await count(db, 'store_listing'), 3);
});

test('the report shows the own position and new competitors', async (t) => {
  const db = await withDb(t);
  await collect(db, config, on('2026-01-01', answer(app(1), app(2))));
  await collect(db, config, on('2026-01-08', answer(app(3), app(1), app(2))));
  assert.match(await report(db, config), /\| x \| 2026-01-08 \| 3 \| App 3, App 1, App 2 \| App 3 \|/);
});

test('keeps the latest icon of each app the search shows', async (t) => {
  const db = await withDb(t);
  await collect(db, config, on('2026-01-01', answer(app(1, { artworkUrl100: 'https://is1.example/1-old.png' }), app(3))));
  await collect(db, config, on('2026-01-02', answer(app(1, { artworkUrl100: 'https://is1.example/1-new.png' }))));
  const { rows } = await db.query(`SELECT store, app, icon_url FROM parallax.app_icon ORDER BY app`);
  assert.deepEqual(rows, [{ store: 'app-store', app: '1', icon_url: 'https://is1.example/1-new.png' }]);
});
