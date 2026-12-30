// Google Play store pages of our app and of followed competitors.
//
// Only the public app detail page is read (/store/apps/details), which Google
// Play's robots.txt allows; its search pages are disallowed, so there are no
// search positions for Google Play. The page carries its data in
// AF_initDataCallback blocks; the field paths below follow google-play-scraper
// (https://github.com/facundoolano/google-play-scraper, MIT, lib/app.js) and can
// change when Google changes the page.

const DETAILS = 'https://play.google.com/store/apps/details';

/** The page language per store country; English where the list has no entry. */
export const LANGUAGE = { de: 'de', at: 'de', ch: 'de', pl: 'pl', fr: 'fr', es: 'es', it: 'it', nl: 'nl', pt: 'pt', br: 'pt', se: 'sv', no: 'no', dk: 'da', fi: 'fi', cz: 'cs', ua: 'uk', lt: 'lt', jp: 'ja', mx: 'es' };

export function playUrl(pkg, country) {
  const url = new URL(DETAILS);
  url.search = new URLSearchParams({ id: pkg, hl: LANGUAGE[country] ?? 'en', gl: country }).toString();
  return url;
}

/** The AF_initDataCallback blocks of a page, by key ('ds:5', …). */
export function parseBlocks(html) {
  const out = {};
  for (const block of html.match(/>AF_initDataCallback[\s\S]*?<\/script/g) ?? []) {
    const key = block.match(/(ds:\d+)'/)?.[1];
    const value = block.match(/data:([\s\S]*?), sideChannel: \{\}\}\);<\//)?.[1];
    if (!key || !value) continue;
    try {
      out[key] = JSON.parse(value);
    } catch {
      // a block we cannot read: skip it
    }
  }
  return out;
}

/** Google writes What's new as HTML: line breaks to newlines, tags dropped, the common entities decoded. */
export function htmlToText(html) {
  if (!html) return null;
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .trim();
}

const at = (data, path) => path.reduce((node, key) => (node == null ? undefined : node[key]), data);

/** The fields Parallax keeps, or null when the page has no app data (unknown package, region lock). */
export function readApp(blocks) {
  const app = at(blocks, ['ds:5', 1, 2]);
  if (!Array.isArray(app)) return null;
  const name = at(app, [0, 0]);
  if (!name) return null;
  const updated = at(blocks, ['ds:3', 0, 12, 8, 0]) ?? at(app, [145, 0, 1, 0]);
  const version = at(app, [140, 0, 0, 0]);
  return {
    name,
    developer: at(app, [68, 0]) ?? null,
    iconUrl: at(app, [95, 0, 3, 2]) ?? null,
    score: typeof at(app, [51, 0, 1]) === 'number' ? at(app, [51, 0, 1]) : null,
    ratings: typeof at(app, [51, 2, 1]) === 'number' ? at(app, [51, 2, 1]) : null,
    reviews: typeof at(app, [51, 3, 1]) === 'number' ? at(app, [51, 3, 1]) : null,
    installs: at(app, [13, 0]) ?? null,
    minInstalls: typeof at(app, [13, 1]) === 'number' ? at(app, [13, 1]) : null,
    version: version || null,
    updatedAt: typeof updated === 'number' ? new Date(updated * 1000).toISOString() : null,
    recentChanges: htmlToText(at(app, [144, 1, 1])),
    screenshots: (at(app, [78, 0]) ?? []).map((s) => at(s, [3, 2])).filter(Boolean),
    price: at(app, [57, 0, 0, 0, 0, 1, 0, 2]) ?? null,
  };
}

async function watchedPlay(db, subject) {
  const { rows } = await db.query(
    `SELECT country, array_agg(package ORDER BY package) AS packages FROM parallax.play_app
     WHERE subject = $1 AND active GROUP BY country ORDER BY country`, [subject]);
  return rows;
}

/** Our app (the project's play_package) is followed in every country of the project. */
export async function syncPlayWatchlist(db, project) {
  if (!project.playPackage) return;
  for (const country of project.countries) {
    await db.query(
      `INSERT INTO parallax.play_app (subject, country, package, origin) VALUES ($1, $2, $3, 'own')
       ON CONFLICT (subject, country, package) DO UPDATE SET origin = 'own', active = true`,
      [project.subject, country, project.playPackage]);
  }
}

/** One snapshot a day per followed package and country, and every update with its notes. */
export async function collectPlay(db, project, fetchText, { now = () => new Date(), log = () => {} } = {}) {
  const day = now().toISOString().slice(0, 10);
  const summary = { snapshots: 0, updates: 0, missing: 0, failed: 0 };
  for (const { country, packages } of await watchedPlay(db, project.subject)) {
    for (const pkg of packages) {
      let app;
      try {
        app = readApp(parseBlocks(await fetchText(playUrl(pkg, country))));
      } catch (error) {
        summary.failed++;
        log(`play ${country} ${pkg}: ${error.message}`);
        continue;
      }
      if (!app) {
        summary.missing++;
        log(`play ${country} ${pkg}: no app data on the page`);
        continue;
      }
      const time = now().toISOString();
      const snap = await db.query(
        `INSERT INTO parallax.play_snapshot (country, package, observed_on, observed_at, name, developer, icon_url, url, score, ratings,
           reviews, installs, min_installs, version, updated_at, recent_changes, screenshots, price)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
         ON CONFLICT (country, package, observed_on) DO NOTHING RETURNING 1`,
        [country, pkg, day, time, app.name, app.developer, app.iconUrl, playUrl(pkg, country).toString(), app.score, app.ratings,
          app.reviews, app.installs, app.minInstalls, app.version, app.updatedAt, app.recentChanges, JSON.stringify(app.screenshots), app.price]);
      summary.snapshots += snap.rows.length;
      if (app.updatedAt) {
        const upd = await db.query(
          `INSERT INTO parallax.play_update (country, package, updated_at, version, recent_changes, first_seen)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING 1`,
          [country, pkg, app.updatedAt, app.version, app.recentChanges, time]);
        summary.updates += upd.rows.length;
      }
    }
    log(`play ${country}: ${packages.length} apps`);
  }
  return summary;
}
