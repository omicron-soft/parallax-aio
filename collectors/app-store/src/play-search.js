// Google Play search positions, read in a real browser.
//
// Google Play's robots.txt disallows /store/search, and Google's terms forbid automated
// access against it. Turning it on is the operator's choice (PARALLAX_PLAY_SEARCH=1, off by
// default), with limits kept here: signed out, a stock browser with its honest user agent,
// no captcha or block circumvention, once a day per query and country, an uneven pause of
// 8 to 20 s between searches. A block or an unexpected page stops Play search until the
// next day.

import { LANGUAGE } from './google-play.js';
import { storeIcon } from './app-store.js';

const SEARCH = 'https://play.google.com/store/search';
const SOURCE_LIMIT = 30;

export function searchUrl(term, country) {
  const url = new URL(SEARCH);
  url.search = new URLSearchParams({ q: term, c: 'apps', hl: LANGUAGE[country] ?? 'en', gl: country.toUpperCase() }).toString();
  return url;
}

// A card's text starts with icon names (Material ligatures such as "info") and badges
// ("AI") before the app's name; an ad carries an ad label and is not a search position.
const ICON = /^[a-z_]+$/;
const BADGE = /^(AI|KI|IA|SI|New|Neu|Nowość)$/i;
const AD = /^(Ad|Ads|Anzeige|Reklama|Sponsored|Gesponsert|Sponsorowane)$/i;
const RATING = /^\d[.,]\d$/;

/** The name and rating in a result card's lines, and whether it is an ad. */
export function readCard(lines) {
  const clean = lines.map((s) => String(s).trim()).filter(Boolean);
  const name = clean.find((s) => !ICON.test(s) && !BADGE.test(s) && !AD.test(s) && !RATING.test(s)) ?? null;
  const rating = Number.parseFloat((clean.find((s) => RATING.test(s)) ?? '').replace(',', '.'));
  return { name, rating: rating >= 1 && rating <= 5 ? rating : null, ad: clean.some((s) => AD.test(s)) };
}

/** Results in page order, each package once, ads left out, at most 30 (the first page). */
export function readResults(links) {
  const out = [];
  for (const l of links) {
    const pkg = l.package?.trim();
    if (!pkg || out.some((o) => o.package === pkg)) continue;
    const card = readCard(l.lines ?? []);
    if (card.ad) continue;
    out.push({ package: pkg, name: card.name, rating: card.rating, icon: l.icon ?? null });
    if (out.length === SOURCE_LIMIT) break;
  }
  return out;
}

/** A page that is not a result list: Google's block page, a consent wall, a captcha. */
export function blocked({ status, url, text }) {
  return status === 429 || status >= 500 || /\/sorry\/|consent\.google|captcha/i.test(url) || /unusual traffic|not a robot/i.test(text ?? '');
}

/** How many query–country pairs still need today's reading. */
export async function playSearchDue(db, project, day) {
  return (await due(db, project, day)).length;
}

/** Query–country pairs of a project without a reading today. */
async function due(db, project, day) {
  const { rows } = await db.query(
    `SELECT term, countries FROM parallax.tracked_query WHERE subject = $1 AND active ORDER BY added_at, term`, [project.subject]);
  const { rows: done } = await db.query(
    `SELECT country, term FROM parallax.play_search WHERE subject = $1 AND observed_on = $2`, [project.subject, day]);
  const pairs = [];
  for (const country of project.countries) {
    for (const q of rows) {
      if (q.countries && !q.countries.includes(country)) continue;
      if (done.some((d) => d.country === country && d.term === q.term)) continue;
      pairs.push({ country, term: q.term });
    }
  }
  return pairs;
}

/**
 * Reads every due search with `open(url)`, which returns { status, url, text, links }.
 * Stops at the first block; the next day starts again.
 */
/** An uneven pause between searches, `min` to `max` ms, so they do not come at a fixed beat. */
export function pauseBetween(min = 8_000, max = 20_000, random = Math.random) {
  return Math.round(min + random() * (max - min));
}

export async function collectPlaySearch(db, project, open, { now = () => new Date(), log = () => {}, pause = () => pauseBetween() } = {}) {
  const day = now().toISOString().slice(0, 10);
  const summary = { searches: 0, failed: 0, blocked: false };
  const pairs = await due(db, project, day);
  for (const [i, { country, term }] of pairs.entries()) {
    const wait = i > 0 ? pause() : 0;
    if (wait) await new Promise((r) => setTimeout(r, wait));
    let page;
    try {
      page = await open(searchUrl(term, country));
    } catch (error) {
      summary.failed++;
      log(`play search ${country} "${term}": ${error.message}`);
      continue;
    }
    if (blocked(page)) {
      summary.blocked = true;
      log(`play search ${country} "${term}": blocked (${page.status} ${page.url}); stopping until tomorrow`);
      break;
    }
    const results = readResults(page.links ?? []);
    const { rows: [search] } = await db.query(
      `INSERT INTO parallax.play_search (subject, country, term, observed_on, observed_at, status, result_count)
       VALUES ($1, $2, $3, $4, $5, 'ok', $6) ON CONFLICT (subject, country, term, observed_on) DO NOTHING RETURNING id`,
      [project.subject, country, term, day, now().toISOString(), results.length]);
    if (search) {
      for (const [n, r] of results.entries()) {
        await db.query(`INSERT INTO parallax.play_search_position VALUES ($1, $2, $3, $4, $5)`, [search.id, n + 1, r.package, r.name, r.rating]);
        await storeIcon(db, 'google-play', r.package, r.icon, now().toISOString());
      }
    }
    summary.searches++;
    log(`play search ${country} "${term}": ${results.length} apps`);
  }
  return summary;
}

/**
 * A browser that opens one search page at a time and reads its result links. With a
 * profile directory it keeps cookies between runs, as a person's browser does; signed out.
 */
export async function openBrowser(executablePath, profileDir) {
  const { chromium } = await import('playwright-core');
  const options = { executablePath, viewport: { width: 1280, height: 900 } };
  const context = profileDir
    ? await chromium.launchPersistentContext(profileDir, options)
    : await (await chromium.launch({ executablePath })).newContext(options);
  const page = context.pages()[0] ?? (await context.newPage());
  return {
    async open(url) {
      // Wait for the result cards, not for a quiet network: the page keeps some requests open.
      const response = await page.goto(String(url), { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await page.waitForSelector('a[href*="/store/apps/details?id="]', { timeout: 20_000 }).catch(() => {});
      await page.waitForTimeout(1_500);
      const links = await page.$$eval('a[href*="/store/apps/details?id="]', (as) => as.map((a) => ({
        package: new URL(a.href).searchParams.get('id'),
        lines: a.innerText.split('\n'),
        // The square thumbnail (…=s64), not the wide screenshot.
        icon: [...a.querySelectorAll('img')].map((i) => i.getAttribute('src') ?? '').find((src) => /=s\d+/.test(src)) ?? null,
      })));
      const text = await page.evaluate(() => document.body?.innerText?.slice(0, 2000) ?? '');
      return { status: response?.status() ?? 0, url: page.url(), text, links };
    },
    close: async () => {
      await context.close();
      await context.browser()?.close();
    },
  };
}
