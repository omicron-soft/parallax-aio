// App Store Connect: our own app's App Store figures (Analytics Reports API) and its reviews.
//
// Apple builds analytics reports only after an ONGOING report request exists for the app; the
// operator creates it once (README, "Store consoles"). Apple stops a request that nobody reads,
// so the collector reads it every day. Report rules (developer.apple.com/documentation/analytics-reports):
// columns are found by name, never by position; a daily instance may hold several dates; a newer
// instance replaces the dates it holds, so instances are read oldest first and replace by day.
import { authorHash } from '../competitors.js';
import { ascToken } from './auth.js';
import { country } from './countries.js';
import { count, decode, parseTable } from './tables.js';
import { fileVersion, markFile, saveReport, saveReview } from './store.js';

const API = 'https://api.appstoreconnect.apple.com';
const STORE = 'app-store';
const REVIEW_PAGES = 20;

/** The analytics reports Parallax reads, by report name, with the metrics each carries. */
export const REPORTS = [
  { kind: 'engagement', category: 'APP_STORE_ENGAGEMENT', name: /^app store discovery and engagement standard$/i, metrics: ['impressions', 'page_views'] },
  { kind: 'downloads', category: 'COMMERCE', name: /^app downloads standard$/i, metrics: ['downloads', 'redownloads'] },
];

/** Apple's source types as short names; anything Apple adds later is kept, lower case. */
export function sourceName(value) {
  const v = String(value ?? '').trim().toLowerCase();
  return { 'app store search': 'search', 'app store browse': 'browse', 'app referrer': 'app-referrer', 'web referrer': 'web-referrer' }[v] ?? (v || 'unavailable');
}

const EVENTS = { impression: 'impressions', 'page view': 'page_views' };
const DOWNLOADS = { 'first-time download': 'downloads', redownload: 'redownloads' };

/** Rows of one report as figures. Rows of other apps, other events and updates are left out. */
export function readReport(kind, rows, appId) {
  const out = [];
  for (const r of rows) {
    if (appId && r['App Apple Identifier'] && r['App Apple Identifier'] !== String(appId)) continue;
    const metric = kind === 'engagement'
      ? EVENTS[String(r.Event ?? '').toLowerCase()]
      : DOWNLOADS[String(r['Download Type'] ?? '').toLowerCase()];
    if (!metric || !/^\d{4}-\d{2}-\d{2}$/.test(r.Date ?? '')) continue;
    out.push({ day: r.Date, country: country(r.Territory), source: sourceName(r['Source Type']), metric, value: count(r.Counts) });
  }
  return out;
}

/** A small API client: a fresh token per run, JSON pages followed through links.next. */
export function ascClient(settings, fetchImpl = fetch) {
  const token = ascToken(settings);
  const get = async (pathOrUrl) => {
    const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${API}${pathOrUrl}`;
    const response = await fetchImpl(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`App Store Connect: HTTP ${response.status} for ${new URL(url).pathname}`);
    return response.json();
  };
  const all = async (path, maxPages = 50) => {
    const data = [];
    let next = path;
    for (let page = 0; next && page < maxPages; page++) {
      const body = await get(next);
      data.push(...(body.data ?? []));
      next = body.links?.next ?? null;
    }
    return data;
  };
  // Report parts are downloaded from the address Apple gives, without our token.
  const download = async (url) => {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error(`App Store Connect report part: HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const post = async (path, body) => {
    const response = await fetchImpl(`${API}${path}`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) throw new Error(`App Store Connect: HTTP ${response.status} for ${path}`);
    return response.json();
  };
  return { get, all, download, post };
}

/** Reads every analytics instance not read yet. */
export async function collectAnalytics(db, appId, client, { now = () => new Date(), log = () => {} } = {}) {
  const summary = { instances: 0, figures: 0, failed: 0, request: null };
  const requests = await client.all(`/v1/apps/${appId}/analyticsReportRequests?filter[accessType]=ONGOING`);
  const request = requests.find((q) => !q.attributes?.stoppedDueToInactivity);
  if (!request) {
    summary.request = requests.length ? 'stopped' : 'missing';
    log(`app store connect ${appId}: no active ONGOING analytics request (${summary.request}); see README, Store consoles`);
    return summary;
  }
  summary.request = 'active';
  for (const spec of REPORTS) {
    const reports = await client.all(`/v1/analyticsReportRequests/${request.id}/reports?filter[category]=${spec.category}`);
    const report = reports.find((r) => spec.name.test(r.attributes?.name ?? ''));
    if (!report) continue; // Apple has not built this report yet
    const instances = (await client.all(`/v1/analyticsReports/${report.id}/instances?filter[granularity]=DAILY&limit=200`))
      .sort((a, b) => String(a.attributes?.processingDate).localeCompare(String(b.attributes?.processingDate)));
    for (const instance of instances) {
      const version = String(instance.attributes?.processingDate ?? '');
      if ((await fileVersion(db, STORE, String(appId), instance.id)) === version) continue;
      try {
        const segments = await client.all(`/v1/analyticsReportInstances/${instance.id}/segments`);
        const rows = [];
        for (const s of segments) rows.push(...parseTable(decode(await client.download(s.attributes.url)), '\t'));
        const at = now().toISOString();
        summary.figures += await saveReport(db, { store: STORE, app: String(appId), report: spec.kind, metrics: spec.metrics, rows: readReport(spec.kind, rows, appId), at });
        await markFile(db, STORE, String(appId), instance.id, version, at);
        summary.instances++;
      } catch (error) {
        summary.failed++;
        log(`app store connect ${spec.kind} ${version}: ${error.message}`);
      }
    }
  }
  return summary;
}

/** New reviews from every territory, newest first, until a page holds one we already have. */
export async function collectAscReviews(db, appId, client, { now = () => new Date() } = {}) {
  let added = 0;
  let next = `/v1/apps/${appId}/customerReviews?sort=-createdDate&limit=200`;
  for (let page = 0; next && page < REVIEW_PAGES; page++) {
    const body = await client.get(next);
    let known = false;
    for (const item of body.data ?? []) {
      const a = item.attributes ?? {};
      if (!(a.rating >= 1 && a.rating <= 5) || !a.createdDate) continue;
      const isNew = await saveReview(db, STORE, String(appId), {
        id: item.id, country: country(a.territory), rating: a.rating, title: a.title, body: a.body,
        author: authorHash(a.reviewerNickname), published: a.createdDate,
      }, now().toISOString());
      if (isNew) added++;
      else known = true;
    }
    next = known ? null : body.links?.next ?? null;
  }
  return added;
}
