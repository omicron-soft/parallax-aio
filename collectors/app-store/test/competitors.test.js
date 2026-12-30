import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collect } from '../src/app-store.js';
import { authorHash, collectDetails, collectReviews, syncWatchlist } from '../src/competitors.js';
import { openDb } from '../src/db.js';

const config = { subject: 's', ownAppId: 9, countries: ['de'], competitors: { autoPerCountry: 2, manual: [{ appId: 7 }] },
  queries: [{ term: 'x' }, { term: 'y' }] };
const app = (trackId, extra = {}) => ({ trackId, trackName: `App ${trackId}`, version: '1.0', releaseNotes: 'notes',
  currentVersionReleaseDate: '2026-01-01T00:00:00Z', averageUserRating: 4.5, userRatingCount: 10, screenshotUrls: ['a'], ...extra });
const on = (day) => () => new Date(`${day}T10:00:00Z`);
const rows = async (db, sql) => (await db.query(sql)).rows;

async function withDb(t) {
  const url = process.env.PARALLAX_TEST_URL;
  const db = await openDb(url ? { url } : { dir: 'memory://' });
  if (url) await db.exec(`TRUNCATE parallax.store_search, parallax.store_listing, parallax.own_app, parallax.watched_app,
    parallax.app_snapshot, parallax.app_version, parallax.app_review, parallax.tracked_query, parallax.subject, parallax.collector_run CASCADE`);
  t.after(() => db.close());
  return db;
}

async function seedSearches(db) {
  // x: 1, 2, 3, 9 (own); y: 2, 3. So 2 and 3 are the strongest competitors.
  const answers = { x: [app(1), app(2), app(3), app(9)], y: [app(2), app(3)] };
  const fetchImpl = async (url) => Response.json({ results: answers[new URL(url).searchParams.get('term')] });
  await collect(db, config, { fetchImpl, pauseMs: 0, now: on('2026-01-01') });
  await db.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'S', '{de}') ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('s', 'x'), ('s', 'y') ON CONFLICT DO NOTHING`);
}

test('the watch list holds the strongest competitors, manual apps and our own', async (t) => {
  const db = await withDb(t);
  await seedSearches(db);
  await syncWatchlist(db, config);
  const list = await rows(db, `SELECT app_id::text AS id, origin, active FROM parallax.watched_app ORDER BY app_id`);
  assert.deepEqual(list, [
    { id: '2', origin: 'auto', active: true },
    { id: '3', origin: 'auto', active: true },
    { id: '7', origin: 'manual', active: true },
    { id: '9', origin: 'own', active: true },
  ]);
});

test('exploratory and removed queries do not pick competitors', async (t) => {
  const db = await withDb(t);
  await seedSearches(db);
  // Only x counts now: 1, 2 and 3 tie on one query each, so the better average position wins.
  await db.query(`UPDATE parallax.tracked_query SET importance = 'exploratory' WHERE term = 'y'`);
  await syncWatchlist(db, config);
  let auto = await rows(db, `SELECT app_id::text AS id FROM parallax.watched_app WHERE origin = 'auto' AND active ORDER BY app_id`);
  assert.deepEqual(auto.map((r) => r.id), ['1', '2']);
  await db.query(`UPDATE parallax.tracked_query SET importance = 'secondary', active = false WHERE term = 'x'`);
  await db.query(`UPDATE parallax.tracked_query SET importance = 'secondary' WHERE term = 'y'`);
  await syncWatchlist(db, config);
  auto = await rows(db, `SELECT app_id::text AS id FROM parallax.watched_app WHERE origin = 'auto' AND active ORDER BY app_id`);
  assert.deepEqual(auto.map((r) => r.id), ['2', '3']);
});

test('an app stopped by hand stays stopped when it is in the top again', async (t) => {
  const db = await withDb(t);
  await seedSearches(db);
  await db.query(`INSERT INTO parallax.watched_app (subject, source, country, app_id, origin, active)
                  VALUES ('s', 'apple-search-api', 'de', 2, 'manual', false)`);
  await syncWatchlist(db, config);
  const [row] = await rows(db, `SELECT active FROM parallax.watched_app WHERE app_id = 2`);
  assert.equal(row.active, false);
});

test('details make one snapshot a day and keep every version once', async (t) => {
  const db = await withDb(t);
  await seedSearches(db);
  await syncWatchlist(db, config);
  let version = '1.0';
  const get = async (url) => ({ results: url.searchParams.get('id').split(',').map((id) => app(Number(id), { version })) });
  await collectDetails(db, config, get, { now: on('2026-01-02') });
  await collectDetails(db, config, get, { now: on('2026-01-02') });
  version = '1.1';
  const second = await collectDetails(db, config, get, { now: on('2026-01-03') });
  assert.deepEqual(second, { snapshots: 4, versions: 4, failed: 0 });
  assert.equal((await rows(db, 'SELECT count(*)::int AS n FROM parallax.app_snapshot'))[0].n, 8);
  assert.equal((await rows(db, 'SELECT count(*)::int AS n FROM parallax.app_version'))[0].n, 8);
});

test('onlyNew collects just the apps followed since the last snapshot', async (t) => {
  const db = await withDb(t);
  await seedSearches(db);
  await syncWatchlist(db, config);
  const asked = [];
  const get = async (url) => {
    asked.push(...url.searchParams.get('id').split(','));
    return { results: url.searchParams.get('id').split(',').map((id) => app(Number(id))) };
  };
  await collectDetails(db, config, get, { now: on('2026-01-02') });
  await db.query(`INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ('s', 'apple-search-api', 'de', 77, 'manual')`);
  asked.length = 0;
  const later = await collectDetails(db, config, get, { now: on('2026-01-02'), onlyNew: true });
  assert.deepEqual(asked, ['77']);
  assert.equal(later.snapshots, 1);
  asked.length = 0;
  await collectDetails(db, config, get, { now: on('2026-01-02'), onlyNew: true });
  assert.deepEqual(asked, []);
});

test('reviews stop at the first known one and keep no author names', async (t) => {
  const db = await withDb(t);
  await db.query(`INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ('s', 'apple-search-api', 'de', 5, 'manual')`);
  const entry = (id) => ({ id: { label: String(id) }, 'im:rating': { label: '4' }, title: { label: 't' }, content: { label: 'b' },
    'im:version': { label: '1.0' }, author: { name: { label: 'Jane Doe' } }, updated: { label: '2026-01-01T00:00:00Z' } });
  let calls = 0;
  const pageOf = (ids) => async (url) => {
    calls++;
    const page = Number(url.pathname.match(/page=(\d+)/)[1]);
    return { feed: { entry: ids.slice((page - 1) * 50, page * 50).map(entry) } };
  };
  const first = Array.from({ length: 120 }, (_, i) => 1000 - i);
  await collectReviews(db, { subject: 's' }, pageOf(first));
  assert.equal(calls, 3);
  calls = 0;
  const summary = await collectReviews(db, { subject: 's' }, pageOf([1001, 1002, ...first]));
  assert.equal(summary.reviews, 2);
  assert.equal(calls, 1);
  const [r] = await rows(db, `SELECT author_hash FROM parallax.app_review LIMIT 1`);
  assert.equal(r.author_hash, authorHash('Jane Doe'));
  assert.ok(!JSON.stringify(await rows(db, 'SELECT * FROM parallax.app_review')).includes('Jane'));
});

test('the config seeds a project once; after that the database decides', async (t) => {
  const { seedFromConfig, appStorePlans } = await import('../src/plan.js');
  const db = await withDb(t);
  const seed = { subject: 's', name: 'S', countries: ['de', 'pl'], ownAppId: 9, queries: [{ term: ' Portfolio ' }, { term: 'x', countries: ['pl'] }] };
  await seedFromConfig(db, seed);
  let [plan] = await appStorePlans(db);
  assert.deepEqual(plan.queries, [{ term: 'portfolio' }, { term: 'x', countries: ['pl'] }]);
  assert.equal(plan.ownAppId, '9');
  await db.query(`UPDATE parallax.tracked_query SET active = false WHERE term = 'x'`);
  await db.query(`INSERT INTO parallax.tracked_query (subject, term, countries) VALUES ('s', 'new one', '{de,fr}')`);
  await db.query(`UPDATE parallax.subject SET name = 'Edited in the app'`);
  await seedFromConfig(db, { ...seed, name: 'From the file' });
  [plan] = await appStorePlans(db);
  assert.deepEqual(plan.queries, [{ term: 'portfolio' }, { term: 'new one', countries: ['de'] }]);
  assert.equal(plan.name, 'Edited in the app');
  await db.query(`INSERT INTO parallax.subject (id, name, countries, app_store) VALUES ('web-only', 'W', '{de}', false)`);
  assert.equal((await appStorePlans(db)).length, 1);
});
