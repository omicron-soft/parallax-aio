import { readFile } from 'node:fs/promises';
import { collect, fetchSearch } from './app-store.js';
import { collectIdeas, hintsFetcher, llmFromEnv, researchRequested, scorePopularity } from './research.js';
import { collectDetails, collectReviews, syncWatchlist, throttle } from './competitors.js';
import { openDb } from './db.js';
import { collectPlay, syncPlayWatchlist } from './google-play.js';
import { collectPlaySearch, openBrowser, playSearchDue } from './play-search.js';
import { appStorePlans, googlePlayProjects, markRun, ranToday, seedFromConfig } from './plan.js';
import { report } from './report.js';
import { collectConsoles } from './console/index.js';

const command = process.argv[2];
if (!['collect', 'report'].includes(command)) {
  console.error('Usage: node src/cli.js collect|report');
  process.exit(2);
}

/** The optional seed config: PARALLAX_COLLECTOR_CONFIG, else config/app-store.json. See config/app-store.example.json. */
async function readConfig() {
  const path = process.env.PARALLAX_COLLECTOR_CONFIG ?? new URL('../config/app-store.json', import.meta.url);
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

/** One page at a time with a pause between them, as for Apple. */
function textThrottle(fetchImpl, pauseMs) {
  let last = 0;
  return async (url, extraHeaders = {}) => {
    const wait = last + pauseMs - Date.now();
    if (last && wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: { 'Accept-Language': url.searchParams.get('hl') ?? 'en', ...extraHeaders } });
    if (response.status === 404) return '';
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  };
}

const db = await openDb();
try {
  await seedFromConfig(db, await readConfig());
  const plans = await appStorePlans(db);
  let failed = 0;
  for (const plan of plans) {
    if (command === 'report') {
      console.log(await report(db, plan));
      continue;
    }
    console.log(`== ${plan.name}`);
    // Positions: every query and country without a reading today, so a new query is picked up within the hour.
    const positions = await collect(db, plan, { log: console.log });
    console.log('positions', positions);
    failed += positions.failed;
    // Competitors once a day: who to follow, their store pages and their reviews.
    const day = new Date().toISOString().slice(0, 10);
    if (!(await ranToday(db, plan.subject, 'competitors', day))) {
      await syncWatchlist(db, plan);
      const get = throttle(fetch, 3500);
      const details = await collectDetails(db, plan, get, { log: console.log });
      const reviews = await collectReviews(db, plan, get, { log: console.log });
      console.log('details', details, 'reviews', reviews);
      failed += details.failed + reviews.failed;
      if (!details.failed && !reviews.failed) await markRun(db, plan.subject, 'competitors', day);
    } else {
      // An app followed since: collect it within the hour. Reviews first, as details give it its first snapshot.
      const get = throttle(fetch, 3500);
      const reviews = await collectReviews(db, plan, get, { log: console.log, onlyNew: true });
      const details = await collectDetails(db, plan, get, { log: console.log, onlyNew: true });
      if (details.snapshots || reviews.reviews) console.log('new follows: details', details, 'reviews', reviews);
      failed += details.failed + reviews.failed;
    }
    // New queries get their popularity within the hour, a few each run; the weekly research rescores all.
    {
      const getText = textThrottle(fetch, 2000);
      await scorePopularity(db, plan, hintsFetcher((url, headers) => getText(url, headers)), { log: console.log, onlyMissing: true, limit: 6 });
    }
    // Keyword research once a week (keyed by the week's Monday), or now when the app asked for it.
    const monday = new Date();
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const week = monday.toISOString().slice(0, 10);
    if ((await researchRequested(db, plan.subject)) || !(await ranToday(db, plan.subject, 'research', week))) {
      const getText = textThrottle(fetch, 2000);
      const hints = hintsFetcher((url, headers) => getText(url, headers));
      await scorePopularity(db, plan, hints, { log: console.log });
      let lastSearch = 0;
      const search = async (term, country) => {
        const wait = lastSearch + 3500 - Date.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        lastSearch = Date.now();
        return fetchSearch(term, country);
      };
      const ideas = await collectIdeas(db, plan, { llm: llmFromEnv(), hints, search, log: console.log });
      console.log('ideas', ideas);
      await markRun(db, plan.subject, 'research', week);
    }
  }
  // Google Play store pages once a day, for projects with Google Play on.
  if (command === 'collect') {
    const day = new Date().toISOString().slice(0, 10);
    const getText = textThrottle(fetch, 3500);
    for (const project of await googlePlayProjects(db)) {
      if (await ranToday(db, project.subject, 'google-play', day)) continue;
      console.log(`== ${project.name} · Google Play`);
      await syncPlayWatchlist(db, project);
      const play = await collectPlay(db, project, getText, { log: console.log });
      console.log('google play', play);
      failed += play.failed;
      if (!play.failed) await markRun(db, project.subject, 'google-play', day);
    }
    // Google Play search in a browser: only where the operator turned it on (see src/play-search.js).
    const chrome = process.env.PARALLAX_CHROME_PATH;
    if (process.env.PARALLAX_PLAY_SEARCH === '1' && chrome) {
      let browser;
      try {
        for (const project of await googlePlayProjects(db)) {
          // A block stops Play search for the rest of the day; otherwise every run reads what is due (new queries).
          if (await ranToday(db, project.subject, 'play-search-blocked', day)) continue;
          if (!(await playSearchDue(db, project, day))) continue;
          browser ??= await openBrowser(chrome, process.env.PARALLAX_BROWSER_PROFILE);
          console.log(`== ${project.name} · Google Play search`);
          const search = await collectPlaySearch(db, project, browser.open, { log: console.log });
          console.log('google play search', search);
          failed += search.failed;
          if (search.blocked) await markRun(db, project.subject, 'play-search-blocked', day);
        }
      } finally {
        await browser?.close();
      }
    }
  }
  // Our own apps' real figures and reviews from App Store Connect and the Play Console, where keys are set.
  if (command === 'collect') {
    failed += await collectConsoles(db, { appStore: plans, googlePlay: await googlePlayProjects(db) }, { log: console.log });
  }
  if (!plans.length) console.log('No project has the App Store switched on.');
  if (failed) process.exitCode = 1;
} finally {
  await db.close();
}
