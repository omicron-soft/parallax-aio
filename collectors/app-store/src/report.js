import { planSearches, SOURCE } from './app-store.js';

const cell = (text) => String(text).replaceAll('|', '\\|').replace(/\s+/g, ' ');

export async function report(db, config) {
  const lines = [`# App Store · ${config.subject}`, '',
    'Order returned by the Apple Search API. The order in the store app may differ.', ''];
  for (const country of [...new Set(planSearches(config).map((item) => item.country))]) {
    lines.push(`## ${country.toUpperCase()}`, '',
      '| Query | Observed (UTC) | Own position | Top 3 | New in top 10 |',
      '| --- | --- | --- | --- | --- |');
    for (const { term } of planSearches(config).filter((item) => item.country === country)) {
      lines.push(await row(db, config, country, term));
    }
    lines.push('');
  }
  return lines.join('\n');
}

async function row(db, config, country, term) {
  const { rows: searches } = await db.query(
    `SELECT id, observed_on::text AS day, status, result_count FROM parallax.store_search
     WHERE subject = $1 AND source = $2 AND country = $3 AND term = $4
     ORDER BY observed_on DESC`, [config.subject, SOURCE, country, term]);
  const [current, previous] = searches.filter((search) => search.status === 'ok');
  if (!current) return `| ${cell(term)} | no data | – | – | – |`;

  const apps = await top(db, current.id);
  const stale = searches[0].status === 'failed' ? ` (failed on ${searches[0].day})` : '';
  let own = 'app ID not set';
  if (config.ownAppId) {
    const { rows } = await db.query(
      'SELECT min(position) AS position FROM parallax.store_position WHERE search_id = $1 AND app_id = $2',
      [current.id, config.ownAppId]);
    own = rows[0].position ?? `not in ${current.result_count}`;
  }
  let entered = 'first reading';
  if (previous) {
    const before = new Set((await top(db, previous.id)).map((app) => String(app.app_id)));
    entered = apps.filter((app) => !before.has(String(app.app_id))).map((app) => app.name).join(', ') || 'none';
  }
  const leaders = apps.slice(0, 3).map((app) => app.name).join(', ') || 'no results';
  return `| ${[term, current.day + stale, own, leaders, entered].map(cell).join(' | ')} |`;
}

async function top(db, searchId) {
  const { rows } = await db.query(
    `SELECT app_id, name FROM parallax.store_position
     WHERE search_id = $1 AND position <= 10 ORDER BY position`, [searchId]);
  return rows;
}
