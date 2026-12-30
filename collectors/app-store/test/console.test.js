import assert from 'node:assert/strict';
import { generateKeyPairSync, createPublicKey, verify, createVerify } from 'node:crypto';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { openDb } from '../src/db.js';
import { ascClient, collectAnalytics, collectAscReviews, readReport, sourceName } from '../src/console/asc.js';
import { ascFromEnv, ascToken, googleToken, playFromEnv } from '../src/console/auth.js';
import { country } from '../src/console/countries.js';
import { collectConsoles } from '../src/console/index.js';
import { collectBulkReports, collectPlayReviews, FILES, readFile, readReview } from '../src/console/play.js';
import { decode, parseTable } from '../src/console/tables.js';

// Made-up apps only: Apple id 1000000001, package org.example.alpha.
const APP = '1000000001';
const PKG = 'org.example.alpha';
const at = () => new Date('2026-03-05T10:00:00Z');

async function withDb(t) {
  const url = process.env.PARALLAX_TEST_URL;
  const db = await openDb(url ? { url } : { dir: 'memory://' });
  if (url) await db.exec('TRUNCATE parallax.console_metric, parallax.console_file, parallax.console_review, parallax.collector_run');
  t.after(() => db.close());
  return db;
}

const figures = async (db, store) => (await db.query(
  `SELECT day::text, country, source, metric, value::int FROM parallax.console_metric WHERE store = $1 ORDER BY day, country, source, metric`, [store])).rows;

const utf16 = (text) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
const tsv = (header, rows) => gzipSync([header.join('\t'), ...rows.map((r) => r.join('\t'))].join('\n'));

test('reads UTF-16 CSV with quotes and gzipped TSV; countries become two lower-case letters', () => {
  const rows = parseTable(decode(utf16('Date,Package Name,Country,Note\r\n2026-03-01,org.example.alpha,DE,"a, ""b"""\r\n')));
  assert.deepEqual(rows, [{ Date: '2026-03-01', 'Package Name': 'org.example.alpha', Country: 'DE', Note: 'a, "b"' }]);
  assert.deepEqual(parseTable(decode(tsv(['A', 'B'], [['1', '2']])), '\t'), [{ A: '1', B: '2' }]);
  assert.deepEqual(['USA', 'gb', 'DEU', 'Worldwide', ''].map(country), ['us', 'gb', 'de', 'zz', 'zz']);
  assert.deepEqual(['App Store search', 'App Store browse', 'Web referrer', '', 'Institutional purchase'].map(sourceName),
    ['search', 'browse', 'web-referrer', 'unavailable', 'institutional purchase']);
});

test('keeps impressions, page views, first downloads and redownloads; leaves taps, updates and other apps out', () => {
  const engagement = readReport('engagement', [
    { Date: '2026-03-01', 'App Apple Identifier': APP, Event: 'Impression', 'Source Type': 'App Store search', Territory: 'US', Counts: '120' },
    { Date: '2026-03-01', 'App Apple Identifier': APP, Event: 'Page view', 'Source Type': 'App Store search', Territory: 'US', Counts: '30' },
    { Date: '2026-03-01', 'App Apple Identifier': APP, Event: 'Tap', 'Source Type': 'App Store search', Territory: 'US', Counts: '9' },
    { Date: '2026-03-01', 'App Apple Identifier': '1000000002', Event: 'Impression', Territory: 'US', Counts: '999' },
  ], APP);
  assert.deepEqual(engagement.map((r) => [r.metric, r.value]), [['impressions', 120], ['page_views', 30]]);
  const downloads = readReport('downloads', [
    { Date: '2026-03-01', 'Download Type': 'First-time Download', 'Source Type': 'App Store browse', Territory: 'DE', Counts: '4' },
    { Date: '2026-03-01', 'Download Type': 'Redownload', 'Source Type': 'App Store browse', Territory: 'DE', Counts: '1' },
    { Date: '2026-03-01', 'Download Type': 'Auto-update', Territory: 'DE', Counts: '50' },
  ], APP);
  assert.deepEqual(downloads.map((r) => [r.metric, r.country, r.source, r.value]), [['downloads', 'de', 'browse', 4], ['redownloads', 'de', 'browse', 1]]);
});

/** A fake App Store Connect: one ONGOING request, the two reports, and the given daily instances. */
function fakeApple(instances, { stopped = false, reviews = [] } = {}) {
  const calls = [];
  const json = (data, next) => Response.json({ data, links: next ? { next } : {} });
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(u.pathname + (init.headers?.Authorization ? ' (token)' : ''));
    if (u.pathname === `/v1/apps/${APP}/analyticsReportRequests`) return json([{ id: 'rq', attributes: { accessType: 'ONGOING', stoppedDueToInactivity: stopped } }]);
    if (u.pathname === '/v1/analyticsReportRequests/rq/reports') {
      const cat = u.searchParams.get('filter[category]');
      return json(cat === 'APP_STORE_ENGAGEMENT'
        ? [{ id: 'r-eng', attributes: { name: 'App Store Discovery and Engagement Standard' } }, { id: 'r-eng-d', attributes: { name: 'App Store Discovery and Engagement Detailed' } }]
        : [{ id: 'r-dl', attributes: { name: 'App Downloads Standard' } }]);
    }
    const inst = u.pathname.match(/^\/v1\/analyticsReports\/(r-eng|r-dl)\/instances$/);
    if (inst) return json(instances.filter((i) => i.report === inst[1]).map((i) => ({ id: i.id, attributes: { processingDate: i.processingDate } })));
    const seg = u.pathname.match(/^\/v1\/analyticsReportInstances\/(.+)\/segments$/);
    if (seg) return json([{ id: `s-${seg[1]}`, attributes: { url: `https://reports.example.test/${seg[1]}.gz` } }]);
    if (u.host === 'reports.example.test') {
      assert.equal(init.headers, undefined, 'report parts are fetched without our token');
      return new Response(instances.find((i) => u.pathname === `/${i.id}.gz`).body);
    }
    if (u.pathname === `/v1/apps/${APP}/customerReviews`) return json(reviews);
    throw new Error(`unexpected ${url}`);
  };
  return { fetchImpl, calls };
}

const ENG = ['Date', 'App Name', 'App Apple Identifier', 'Event', 'Page Type', 'Source Type', 'Engagement Type', 'Device', 'Platform Version', 'Territory', 'Counts', 'Unique Counts'];
const DL = ['Date', 'App Name', 'App Apple Identifier', 'Download Type', 'App Version', 'Device', 'Platform Version', 'Source Type', 'Page Type', 'Pre-Order', 'Territory', 'Counts'];
const eng = (date, event, count, territory = 'US', source = 'App Store search') => [date, 'Alpha', APP, event, 'No page', source, '', 'iPhone', 'iOS 26', territory, String(count), '1'];
const dl = (date, type, count) => [date, 'Alpha', APP, type, '1.0', 'iPhone', 'iOS 26', 'App Store search', 'Product page', '', 'US', String(count)];
const settings = (() => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { issuerId: 'issuer-x', keyId: 'KEYX', privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
})();

test('a newer Apple instance replaces the days it holds, so a restated day is not counted twice', async (t) => {
  const db = await withDb(t);
  const first = [
    { report: 'r-eng', id: 'i1', processingDate: '2026-03-02', body: tsv(ENG, [eng('2026-03-01', 'Impression', 100), eng('2026-03-01', 'Impression', 20, 'US', 'App Store browse'), eng('2026-03-01', 'Page view', 10)]) },
    { report: 'r-dl', id: 'd1', processingDate: '2026-03-02', body: tsv(DL, [dl('2026-03-01', 'First-time Download', 3), dl('2026-03-01', 'Manual update', 40)]) },
  ];
  const apple = fakeApple(first);
  const s1 = await collectAnalytics(db, APP, ascClient(settings, apple.fetchImpl), { now: at });
  assert.deepEqual(s1, { instances: 2, figures: 4, failed: 0, request: 'active' });
  // The next day Apple restates 1 March (late events) and adds 2 March.
  const second = [...first, { report: 'r-eng', id: 'i2', processingDate: '2026-03-03', body: tsv(ENG, [eng('2026-03-01', 'Impression', 130), eng('2026-03-02', 'Impression', 90)]) }];
  const s2 = await collectAnalytics(db, APP, ascClient(settings, fakeApple(second).fetchImpl), { now: at });
  assert.equal(s2.instances, 1, 'instances read before are not read again');
  assert.deepEqual(await figures(db, 'app-store'), [
    { day: '2026-03-01', country: 'us', source: 'search', metric: 'downloads', value: 3 },
    { day: '2026-03-01', country: 'us', source: 'search', metric: 'impressions', value: 130 },
    { day: '2026-03-02', country: 'us', source: 'search', metric: 'impressions', value: 90 },
  ]);
});

test('without an active ONGOING request nothing is read and the log says why', async (t) => {
  const db = await withDb(t);
  const lines = [];
  const apple = fakeApple([], { stopped: true });
  const s = await collectAnalytics(db, APP, ascClient(settings, apple.fetchImpl), { log: (l) => lines.push(l) });
  assert.equal(s.request, 'stopped');
  assert.match(lines[0], /no active ONGOING analytics request \(stopped\)/);
  assert.equal(apple.calls.length, 1);
});

test('Apple reviews from every territory are kept once, with the author as a salted hash only', async (t) => {
  const db = await withDb(t);
  const reviews = [{ id: 'rv1', attributes: { rating: 5, title: 'Great', body: 'Works', reviewerNickname: 'Person A', territory: 'DEU', createdDate: '2026-03-01T08:00:00Z' } }];
  assert.equal(await collectAscReviews(db, APP, ascClient(settings, fakeApple([], { reviews }).fetchImpl), { now: at }), 1);
  assert.equal(await collectAscReviews(db, APP, ascClient(settings, fakeApple([], { reviews }).fetchImpl), { now: at }), 0);
  const { rows } = await db.query('SELECT country, rating, author_hash FROM parallax.console_review');
  assert.equal(rows[0].country, 'de');
  assert.match(rows[0].author_hash, /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(rows).includes('Person A'));
});

/** A fake Google: token endpoint, a bucket listing, files and the reviews API. */
function fakeGoogle({ objects = {}, reviews = [], denyBucket = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(u.pathname);
    if (u.host === 'oauth2.example.test') return Response.json({ access_token: 'tok' });
    assert.equal(init.headers?.Authorization, 'Bearer tok');
    if (u.pathname === '/storage/v1/b/pubsite_prod_test/o') {
      if (denyBucket) return Response.json({ error: { status: 'PERMISSION_DENIED' } }, { status: 403 });
      const prefix = u.searchParams.get('prefix');
      return Response.json({ items: Object.entries(objects).filter(([n]) => n.startsWith(prefix)).map(([name, o]) => ({ name, generation: o.generation })) });
    }
    const file = u.pathname.match(/^\/storage\/v1\/b\/pubsite_prod_test\/o\/(.+)$/);
    if (file) return new Response(objects[decodeURIComponent(file[1])].body);
    if (u.pathname === `/androidpublisher/v3/applications/${PKG}/reviews`) return Response.json({ reviews });
    throw new Error(`unexpected ${url}`);
  };
  return { fetchImpl, calls };
}
const client = (fetchImpl, bucket = 'pubsite_prod_test') => ({
  bucket,
  request: async (url, as = 'json') => {
    const r = await fetchImpl(url, { headers: { Authorization: 'Bearer tok' } });
    if (!r.ok) throw Object.assign(new Error(`Google: HTTP ${r.status}`), { status: r.status });
    return as === 'json' ? r.json() : Buffer.from(await r.arrayBuffer());
  },
});

const installs = (rows) => utf16(['Date,Package Name,Country,Daily Device Installs,Daily User Installs,Daily User Uninstalls', ...rows].join('\n'));
const perf = (rows) => utf16(['Date,Package name,Country/region,Store listing acquisitions,Store listing visitors,Store listing conversion rate', ...rows].join('\n'));

test('Play month files are re-read when their generation changes and replace the days, not add to them', async (t) => {
  const db = await withDb(t);
  const objects = {
    [`stats/installs/installs_${PKG}_202603_country.csv`]: { generation: '1', body: installs([`2026-03-01,${PKG},PL,9,7,1`]) },
    [`stats/installs/installs_${PKG}_202603_overview.csv`]: { generation: '1', body: installs([`2026-03-01,${PKG},,9,999,1`]) },
    [`stats/store_performance/store_performance_${PKG}_202603_country.csv`]: { generation: '1', body: perf([`2026-03-01,${PKG},PL,7,50,14%`]) },
  };
  const s1 = await collectBulkReports(db, PKG, client(fakeGoogle({ objects }).fetchImpl), { now: at });
  assert.deepEqual(s1, { files: 2, figures: 4, failed: 0, closed: 0 });
  const again = fakeGoogle({ objects });
  await collectBulkReports(db, PKG, client(again.fetchImpl), { now: at });
  assert.ok(!again.calls.some((c) => c.includes('%2F') || c.endsWith('.csv')), 'unchanged files are not downloaded again');
  objects[`stats/installs/installs_${PKG}_202603_country.csv`] = { generation: '2', body: installs([`2026-03-01,${PKG},PL,9,8,1`, `2026-03-02,${PKG},PL,3,2,0`]) };
  await collectBulkReports(db, PKG, client(fakeGoogle({ objects }).fetchImpl), { now: at });
  assert.deepEqual((await figures(db, 'google-play')).map((r) => `${r.day} ${r.country} ${r.metric}=${r.value}`), [
    '2026-03-01 pl installs=8', '2026-03-01 pl listing_acquisitions=7', '2026-03-01 pl listing_visitors=50', '2026-03-01 pl uninstalls=1',
    '2026-03-02 pl installs=2',
  ]);
});

test('a bucket Google has not opened yet is not a failure: the log says so and the next day tries again', async (t) => {
  const db = await withDb(t);
  const lines = [];
  const s = await collectBulkReports(db, PKG, client(fakeGoogle({ denyBucket: true }).fetchImpl), { log: (l) => lines.push(l) });
  assert.deepEqual(s, { files: 0, figures: 0, failed: 0, closed: FILES.length });
  assert.match(lines[0], /HTTP 403.*not opened the report bucket/);
  assert.equal(readFile(FILES[0], [{ Date: 'bad' }]).length, 0);
});

test('Play reviews: title and body split at the tab, an edited review is updated, not duplicated', async (t) => {
  const db = await withDb(t);
  const review = (stars, text, seconds) => ({ reviewId: 'g1', authorName: 'Person B', comments: [{ userComment: { text, starRating: stars, reviewerLanguage: 'pl', appVersionName: '2.0', lastModified: { seconds: String(seconds) } } }] });
  assert.deepEqual(readReview(review(4, 'Title\tBody text', 1772352000)), {
    id: 'g1', language: 'pl', rating: 4, title: 'Title', body: 'Body text', version: '2.0', author: readReview(review(4, 'x', 1)).author, published: '2026-03-01T08:00:00.000Z',
  });
  assert.equal(readReview({ reviewId: 'g2', comments: [{ developerComment: { text: 'thanks' } }] }), null);
  assert.equal(await collectPlayReviews(db, PKG, client(fakeGoogle({ reviews: [review(2, 'Bad', 1772352000)] }).fetchImpl), { now: at }), 1);
  assert.equal(await collectPlayReviews(db, PKG, client(fakeGoogle({ reviews: [review(5, 'Fixed now', 1772438400)] }).fetchImpl), { now: at }), 0);
  const { rows } = await db.query('SELECT rating, body FROM parallax.console_review WHERE store = $1', ['google-play']);
  assert.deepEqual(rows, [{ rating: 5, body: 'Fixed now' }]);
});

test('tokens: the App Store Connect token verifies with the key; the Google assertion is signed by the account', async () => {
  const token = ascToken(settings, Date.parse('2026-03-01T00:00:00Z'));
  const [h, p, s] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'ES256', kid: 'KEYX', typ: 'JWT' });
  assert.deepEqual(JSON.parse(Buffer.from(p, 'base64url')), { iss: 'issuer-x', iat: 1772323200, exp: 1772324400, aud: 'appstoreconnect-v1' });
  assert.ok(verify('sha256', Buffer.from(`${h}.${p}`), { key: createPublicKey(settings.privateKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));

  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const account = { type: 'service_account', client_email: 'robot@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://oauth2.example.test/token' };
  let assertion;
  const got = await googleToken(account, async (url, init) => { assertion = new URLSearchParams(init.body).get('assertion'); return Response.json({ access_token: 'tok' }); });
  assert.equal(got, 'tok');
  const [gh, gp, gs] = assertion.split('.');
  assert.equal(JSON.parse(Buffer.from(gp, 'base64url')).iss, 'robot@example.test');
  assert.ok(createVerify('RSA-SHA256').update(`${gh}.${gp}`).verify(publicKey, Buffer.from(gs, 'base64url')));
});

test('settings: nothing without keys; the bucket is kept as its bare name', () => {
  assert.equal(ascFromEnv({}), null);
  assert.equal(playFromEnv({}), null);
  assert.throws(() => playFromEnv({ PARALLAX_PLAY_SERVICE_ACCOUNT: '{"type":"user"}' }), /not a service account/);
  const sa = JSON.stringify({ type: 'service_account', client_email: 'a@b', private_key: 'k' });
  assert.equal(playFromEnv({ PARALLAX_PLAY_SERVICE_ACCOUNT: sa, PARALLAX_PLAY_REPORTS_BUCKET: 'gs://pubsite_prod_test/stats/installs/' }).bucket, 'pubsite_prod_test');
});

test('without console keys the collector contacts nobody', async (t) => {
  const db = await withDb(t);
  const failed = await collectConsoles(db, { appStore: [{ subject: 's', name: 'S', ownAppId: APP }], googlePlay: [{ subject: 's', name: 'S', playPackage: PKG }] },
    { env: {}, fetchImpl: () => assert.fail('must not fetch') });
  assert.equal(failed, 0);
});

test('once a day per project: a second run the same day reads nothing', async (t) => {
  const db = await withDb(t);
  const apple = fakeApple([{ report: 'r-eng', id: 'i1', processingDate: '2026-03-02', body: tsv(ENG, [eng('2026-03-01', 'Impression', 5)]) }]);
  const env = { PARALLAX_ASC_ISSUER_ID: settings.issuerId, PARALLAX_ASC_KEY_ID: settings.keyId, PARALLAX_ASC_PRIVATE_KEY: settings.privateKey };
  const projects = { appStore: [{ subject: 's', name: 'S', ownAppId: APP }] };
  assert.equal(await collectConsoles(db, projects, { env, fetchImpl: apple.fetchImpl, now: at }), 0);
  const before = apple.calls.length;
  await collectConsoles(db, projects, { env, fetchImpl: apple.fetchImpl, now: at });
  assert.equal(apple.calls.length, before);
});
