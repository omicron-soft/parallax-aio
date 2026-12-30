import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blocked, collectPlaySearch, pauseBetween, playSearchDue, readResults, searchUrl } from '../src/play-search.js';
import { openDb } from '../src/db.js';

const on = (day) => () => new Date(`${day}T10:00:00Z`);
const project = { subject: 's', countries: ['gb', 'de'] };

async function withDb(t) {
  const db = await openDb({ dir: 'memory://' });
  await db.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'S', '{gb,de}')`);
  await db.query(`INSERT INTO parallax.tracked_query (subject, term, countries) VALUES ('s', 'portfolio tracker', NULL), ('s', 'dividenden', '{de}')`);
  t.after(() => db.close());
  return db;
}

test('the search URL names the query, the country and its language', () => {
  assert.equal(String(searchUrl('dividenden', 'de')), 'https://play.google.com/store/search?q=dividenden&c=apps&hl=de&gl=DE');
  assert.equal(searchUrl('portfolio tracker', 'gb').searchParams.get('hl'), 'en');
});

test('results keep page order, each package once, ads left out, names past icons and badges', () => {
  const results = readResults([
    { package: 'a', lines: ['App A', 'Dev A', '4.7'] },
    { package: 'a', lines: ['App A again'] },
    { package: 'x', lines: ['Anzeige', 'Paid App', 'Dev X', '4.9'] },
    { package: 'b', lines: ['info', 'AI', ' Portfolio X - Stock Tracker ', 'Foliomax', '4,2'], icon: 'https://play-lh.example/b=s64' },
    { package: 'c', lines: ['App C', 'Dev C'] },
    { package: null, lines: ['not an app'] },
  ]);
  assert.deepEqual(results, [
    { package: 'a', name: 'App A', rating: 4.7, icon: null },
    { package: 'b', name: 'Portfolio X - Stock Tracker', rating: 4.2, icon: 'https://play-lh.example/b=s64' },
    { package: 'c', name: 'App C', rating: null, icon: null },
  ]);
});

test('the pause between searches is uneven, from 8 to 20 seconds', () => {
  assert.equal(pauseBetween(8000, 20000, () => 0), 8000);
  assert.equal(pauseBetween(8000, 20000, () => 0.999999), 20000);
  const waits = Array.from({ length: 50 }, () => pauseBetween());
  assert.ok(waits.every((w) => w >= 8000 && w <= 20000));
  assert.ok(new Set(waits).size > 40);
});

test('a block page, a consent wall or a captcha is not a result list', () => {
  assert.equal(blocked({ status: 200, url: 'https://play.google.com/store/search?q=x', text: 'Apps' }), false);
  assert.equal(blocked({ status: 429, url: 'https://play.google.com/store/search?q=x', text: '' }), true);
  assert.equal(blocked({ status: 200, url: 'https://www.google.com/sorry/index?continue=x', text: '' }), true);
  assert.equal(blocked({ status: 200, url: 'https://consent.google.com/m?continue=x', text: '' }), true);
  assert.equal(blocked({ status: 200, url: 'https://play.google.com/store/search', text: 'Our systems have detected unusual traffic' }), true);
});

test('reads every due query and country once a day, in page order', async (t) => {
  const db = await withDb(t);
  const opened = [];
  const open = async (url) => {
    opened.push(`${url.searchParams.get('gl')} ${url.searchParams.get('q')}`);
    return { status: 200, url: String(url), text: '', links: [{ package: 'p1', lines: ['First', 'Dev', '4.5'], icon: 'https://play-lh.example/p1=s64' }, { package: 'p2', lines: ['Second', 'Dev'] }] };
  };
  const first = await collectPlaySearch(db, project, open, { now: on('2026-12-29'), pause: () => 0 });
  assert.deepEqual(first, { searches: 3, failed: 0, blocked: false });
  assert.deepEqual(opened.sort(), ['DE dividenden', 'DE portfolio tracker', 'GB portfolio tracker']);
  const again = await collectPlaySearch(db, project, open, { now: on('2026-12-29'), pause: () => 0 });
  assert.equal(again.searches, 0);
  const { rows } = await db.query(`SELECT p.position, p.package, p.rating::float FROM parallax.play_search_position p
    JOIN parallax.play_search s ON s.id = p.search_id WHERE s.country = 'gb' ORDER BY p.position`);
  assert.deepEqual(rows, [{ position: 1, package: 'p1', rating: 4.5 }, { position: 2, package: 'p2', rating: null }]);
  const icons = (await db.query(`SELECT store, app, icon_url FROM parallax.app_icon`)).rows;
  assert.deepEqual(icons, [{ store: 'google-play', app: 'p1', icon_url: 'https://play-lh.example/p1=s64' }]);
  assert.equal(await playSearchDue(db, project, '2026-12-29'), 0);
});

test('stops at the first block and keeps nothing for that search', async (t) => {
  const db = await withDb(t);
  let calls = 0;
  const open = async (url) => {
    calls++;
    return { status: 200, url: 'https://www.google.com/sorry/index', text: '', links: [] };
  };
  const result = await collectPlaySearch(db, project, open, { now: on('2026-12-29'), pause: () => 0 });
  assert.deepEqual(result, { searches: 0, failed: 0, blocked: true });
  assert.equal(calls, 1);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM parallax.play_search')).rows[0].n, 0);
});
