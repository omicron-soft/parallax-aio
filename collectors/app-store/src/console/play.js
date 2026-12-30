// Google Play Console: our own app's installs and store listing figures (bulk reports in the
// account's Cloud Storage bucket) and its reviews (Play Developer API).
//
// Bulk reports (support.google.com/googleplay/android-developer/answer/6135870) are monthly CSV
// files, UTF-16, rewritten every day for the current month: a file is read again when its
// generation changes, and replaces the days it holds. The reviews API returns only reviews with
// text created or changed in the last week, so it is read every day.
import { authorHash } from '../competitors.js';
import { googleToken } from './auth.js';
import { count, decode, parseTable } from './tables.js';
import { fileVersion, markFile, saveReport, saveReview } from './store.js';

const STORE = 'google-play';
const PUBLISHER = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications';
const STORAGE = 'https://storage.googleapis.com/storage/v1/b';

/** The report files Parallax reads, with the column each metric comes from (first one present wins). */
export const FILES = [
  { kind: 'installs', prefix: (pkg) => `stats/installs/installs_${pkg}_`,
    columns: { installs: ['Daily User Installs', 'Install events'], uninstalls: ['Daily User Uninstalls', 'Uninstall events'] } },
  { kind: 'store-performance', prefix: (pkg) => `stats/store_performance/store_performance_${pkg}_`,
    columns: { listing_visitors: ['Store listing visitors'], listing_acquisitions: ['Store listing acquisitions'] } },
];

const pick = (row, names) => names.find((n) => n in row);

/** Rows of one country file as figures. The country column is named "Country" or "Country/region". */
export function readFile(spec, rows) {
  const out = [];
  for (const r of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.Date ?? '')) continue;
    const place = String(r[pick(r, ['Country', 'Country/region', 'Country / region']) ?? ''] ?? '').trim().toLowerCase();
    const country = /^[a-z]{2}$/.test(place) ? place : 'zz';
    for (const [metric, names] of Object.entries(spec.columns)) {
      const column = pick(r, names);
      if (column) out.push({ day: r.Date, country, source: '', metric, value: count(r[column]) });
    }
  }
  return out;
}

/** A Google API client with one access token per run. */
export async function playClient(settings, fetchImpl = fetch) {
  const token = await googleToken(settings.account, fetchImpl);
  const request = async (url, as = 'json') => {
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(120_000) });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw Object.assign(new Error(`Google: HTTP ${response.status} for ${new URL(url).pathname}${body.error?.status ? ` (${body.error.status})` : ''}`), { status: response.status });
    }
    return as === 'json' ? response.json() : Buffer.from(await response.arrayBuffer());
  };
  return { request, bucket: settings.bucket };
}

/** Reads every country file of the app that is new or changed since the last run. */
export async function collectBulkReports(db, pkg, client, { now = () => new Date(), log = () => {} } = {}) {
  const summary = { files: 0, figures: 0, failed: 0, closed: 0 };
  if (!client.bucket) return summary;
  for (const spec of FILES) {
    let objects;
    try {
      const url = `${STORAGE}/${encodeURIComponent(client.bucket)}/o?prefix=${encodeURIComponent(spec.prefix(pkg))}&fields=items(name,generation)`;
      objects = ((await client.request(url)).items ?? []).filter((o) => o.name.endsWith('_country.csv')).sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      // 403: Google has not opened the bucket to the account yet (it takes hours after the
      // permission). Not a failure: the next day's run tries again.
      if (error.status === 403) summary.closed++;
      else summary.failed++;
      log(`google play ${spec.kind} ${pkg}: ${error.message}${error.status === 403 ? '; Google has not opened the report bucket to this account yet, trying again tomorrow' : ''}`);
      continue;
    }
    for (const o of objects) {
      if ((await fileVersion(db, STORE, pkg, o.name)) === String(o.generation)) continue;
      try {
        const bytes = await client.request(`${STORAGE}/${encodeURIComponent(client.bucket)}/o/${encodeURIComponent(o.name)}?alt=media`, 'bytes');
        const at = now().toISOString();
        summary.figures += await saveReport(db, { store: STORE, app: pkg, report: spec.kind, metrics: Object.keys(spec.columns), rows: readFile(spec, parseTable(decode(bytes))), at });
        await markFile(db, STORE, pkg, o.name, String(o.generation), at);
        summary.files++;
      } catch (error) {
        summary.failed++;
        log(`google play ${o.name}: ${error.message}`);
      }
    }
  }
  return summary;
}

/** A review from the API: Google puts title and body in one text, a tab between them. */
export function readReview(item) {
  const c = item.comments?.find((x) => x.userComment)?.userComment;
  if (!c || !(c.starRating >= 1 && c.starRating <= 5) || !c.lastModified?.seconds) return null;
  const text = c.originalText ?? c.text ?? '';
  const tab = text.indexOf('\t');
  return {
    id: item.reviewId, language: c.reviewerLanguage ?? null, rating: c.starRating,
    title: tab >= 0 ? text.slice(0, tab).trim() || null : null, body: (tab >= 0 ? text.slice(tab + 1) : text).trim() || null,
    version: c.appVersionName ?? null, author: authorHash(item.authorName),
    published: new Date(Number(c.lastModified.seconds) * 1000).toISOString(),
  };
}

/** Reviews of the last week, all pages (Google keeps no older ones in the API). */
export async function collectPlayReviews(db, pkg, client, { now = () => new Date() } = {}) {
  let added = 0;
  let token = '';
  for (let page = 0; page < 20; page++) {
    const url = new URL(`${PUBLISHER}/${encodeURIComponent(pkg)}/reviews`);
    url.searchParams.set('maxResults', '100');
    if (token) url.searchParams.set('token', token);
    const body = await client.request(url.toString());
    for (const item of body.reviews ?? []) {
      const r = readReview(item);
      if (r && (await saveReview(db, STORE, pkg, r, now().toISOString()))) added++;
    }
    token = body.tokenPagination?.nextPageToken ?? '';
    if (!token) break;
  }
  return added;
}
