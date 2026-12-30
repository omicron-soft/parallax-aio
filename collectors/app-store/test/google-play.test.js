import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectPlay, htmlToText, parseBlocks, playUrl, readApp, syncPlayWatchlist } from '../src/google-play.js';
import { openDb } from '../src/db.js';

/** A page shaped like Google Play's: the app array at ds:5[1][2], the update time at ds:3. */
function page({ name = 'App A', ratings = 100, updated = 1767225600, version = '1.0', notes = 'New things' } = {}) {
  const app = [];
  app[0] = [name];
  app[13] = ['1.000+', 1000];
  app[51] = [[null, 4.5], null, [null, ratings], [null, 7]];
  app[68] = ['Dev Co'];
  app[78] = [[[null, null, null, [null, null, 'https://img/1']]]];
  app[95] = [[null, null, null, [null, null, 'https://img/icon']]];
  app[140] = [[[version]]];
  app[144] = [null, [null, notes]];
  const block = (key, data) => `<script>AF_initDataCallback({key: '${key}', hash: '1', data:${JSON.stringify(data)}, sideChannel: {}});</script>`;
  return `<html>${block('ds:5', [null, [null, null, app]])}${block('ds:3', [[null, null, null, null, null, null, null, null, null, null, null, null, [null, null, null, null, null, null, null, null, [updated]]]])}</html>`;
}

async function withDb(t) {
  const url = process.env.PARALLAX_TEST_URL;
  const db = await openDb(url ? { url } : { dir: 'memory://' });
  if (url) await db.exec('TRUNCATE parallax.play_app, parallax.play_snapshot, parallax.play_update');
  t.after(() => db.close());
  return db;
}

test('reads the fields from the page data and builds the country URL', () => {
  const app = readApp(parseBlocks(page()));
  assert.deepEqual(app, {
    name: 'App A', developer: 'Dev Co', iconUrl: 'https://img/icon', score: 4.5, ratings: 100, reviews: 7, installs: '1.000+',
    minInstalls: 1000, version: '1.0', updatedAt: '2026-01-01T00:00:00.000Z', recentChanges: 'New things', screenshots: ['https://img/1'], price: null,
  });
  assert.equal(readApp(parseBlocks('<html>no data</html>')), null);
  assert.equal(htmlToText('- Charts<br>- Fixes &amp; more<br/><b>Thanks</b>'), '- Charts\n- Fixes & more\nThanks');
  assert.equal(playUrl('com.a.b', 'de').toString(), 'https://play.google.com/store/apps/details?id=com.a.b&hl=de&gl=de');
  assert.equal(playUrl('com.a.b', 'gb').searchParams.get('hl'), 'en');
});

test('follows our app in every country, snapshots once a day and keeps each update', async (t) => {
  const db = await withDb(t);
  await syncPlayWatchlist(db, { subject: 's', countries: ['de', 'pl'], playPackage: 'com.example.app' });
  await db.query(`INSERT INTO parallax.play_app (subject, country, package, origin) VALUES ('s', 'de', 'com.rival.app', 'manual')`);
  let html = page();
  const fetchText = async () => html;
  const first = await collectPlay(db, { subject: 's' }, fetchText, { now: () => new Date('2026-01-02T08:00:00Z') });
  assert.deepEqual(first, { snapshots: 3, updates: 3, missing: 0, failed: 0 });
  await collectPlay(db, { subject: 's' }, fetchText, { now: () => new Date('2026-01-02T09:00:00Z') });
  html = page({ ratings: 120, updated: 1767398400, version: '1.1' });
  const next = await collectPlay(db, { subject: 's' }, fetchText, { now: () => new Date('2026-01-03T08:00:00Z') });
  assert.deepEqual(next, { snapshots: 3, updates: 3, missing: 0, failed: 0 });
  const { rows } = await db.query(`SELECT count(*)::int AS n FROM parallax.play_snapshot`);
  assert.equal(rows[0].n, 6);
  html = '';
  const gone = await collectPlay(db, { subject: 's' }, fetchText, { now: () => new Date('2026-01-04T08:00:00Z') });
  assert.equal(gone.missing, 3);
});
