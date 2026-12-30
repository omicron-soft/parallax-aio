// Keyword research once a week per project, or when the app asks for it:
//  1. a popularity proxy for every followed query: the shortest prefix at which
//     the App Store's autocomplete offers it, and its place in that list;
//  2. new ideas from a language model, each checked against the store (does the
//     autocomplete know it, how many apps does a search return, who leads).
// The autocomplete is an unofficial endpoint: requests are spaced out and few.

import http from 'node:http';
import https from 'node:https';

/** Apple's storefront ids for its search hints (public values). */
export const STOREFRONTS = {
  us: 143441, gb: 143444, de: 143443, fr: 143442, pl: 143478, es: 143454, it: 143450, nl: 143452, at: 143445,
  ch: 143459, se: 143456, no: 143457, dk: 143458, fi: 143447, ie: 143449, be: 143446, pt: 143453, cz: 143489,
  ca: 143455, au: 143460, nz: 143461, jp: 143462, br: 143503, mx: 143468, in: 143467, ua: 143492, lt: 143520,
};

const LANGUAGES = { de: 'German', at: 'German', ch: 'German', pl: 'Polish', fr: 'French', es: 'Spanish', it: 'Italian', nl: 'Dutch', pt: 'Portuguese', br: 'Portuguese', se: 'Swedish', no: 'Norwegian', dk: 'Danish', fi: 'Finnish', cz: 'Czech', ua: 'Ukrainian', lt: 'Lithuanian', jp: 'Japanese', mx: 'Spanish' };

export function hintsFetcher(fetchText) {
  return async (term, country) => {
    const storefront = STOREFRONTS[country];
    if (!storefront) return [];
    const url = new URL('https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints');
    url.search = new URLSearchParams({ clientApplication: 'Software', term }).toString();
    const body = await fetchText(url, { 'X-Apple-Store-Front': `${storefront}-1,29` });
    return [...body.matchAll(/<key>term<\/key>\s*<string>([^<]+)<\/string>/g)]
      .map((m) => m[1].replace(/&amp;/g, '&').trim().toLowerCase())
      .filter((t, i, all) => t && all.indexOf(t) === i);
  };
}

/** 100 when one letter is enough and the query leads the list; 5 when the autocomplete never offers it. */
export async function popularity(term, country, hints) {
  const max = Math.min(term.length, 15);
  for (let k = 1; k <= max; k++) {
    if (term[k - 1] === ' ') continue;
    const list = await hints(term.slice(0, k), country);
    const rank = list.indexOf(term);
    if (rank >= 0) {
      const score = Math.round(100 * (1 - (k - 1) / Math.max(term.length, 2)) - rank * 4);
      return { popularity: Math.max(5, Math.min(100, score)), prefixLen: k, hintRank: rank };
    }
  }
  return { popularity: 5, prefixLen: null, hintRank: null };
}

/**
 * Scores every query and country; with onlyMissing, only pairs that have no score yet
 * (new queries), at most `limit` of them, so a frequent run stays short.
 */
export async function scorePopularity(db, plan, hints, { now = () => new Date(), log = () => {}, onlyMissing = false, limit = Infinity } = {}) {
  const day = now().toISOString().slice(0, 10);
  let done = 0;
  const scored = onlyMissing
    ? new Set((await db.query(`SELECT country || ' ' || term AS k FROM parallax.query_metric WHERE subject = $1`, [plan.subject])).rows.map((r) => r.k))
    : new Set();
  for (const q of plan.queries) {
    for (const country of q.countries ?? plan.countries) {
      if (!STOREFRONTS[country] || scored.has(`${country} ${q.term}`)) continue;
      if (done >= limit) break;
      const p = await popularity(q.term, country, hints);
      await db.query(
        `INSERT INTO parallax.query_metric VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (subject, country, term) DO UPDATE SET checked_on = excluded.checked_on, popularity = excluded.popularity,
           prefix_len = excluded.prefix_len, hint_rank = excluded.hint_rank`,
        [plan.subject, country, q.term, day, p.popularity, p.prefixLen, p.hintRank]);
      done++;
    }
  }
  if (done || !onlyMissing) log(`popularity: ${done} queries scored`);
  return done;
}

/** Lines of a model's answer as query candidates: bullets and numbers stripped, lower case, 2–40 characters. */
export function candidates(text) {
  return [...new Set(text.split('\n')
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/["“”„«»]/g, '').replace(/\s+/g, ' ').trim().toLowerCase())
    .filter((l) => l.length >= 2 && l.length <= 40 && !/[:?!]$/.test(l)))];
}

export function ideaPrompt({ name, country, followed, competitors }) {
  const language = LANGUAGES[country] ?? 'English';
  return [
    `You help with App Store search optimisation for an app called "${name}".`,
    `Store country: ${country.toUpperCase()}. People there search in ${language}${language === 'English' ? '' : ' and sometimes in English'}.`,
    `Queries already followed there: ${followed.join(', ') || 'none'}.`,
    `Apps that lead those searches: ${competitors.join(', ') || 'unknown'}.`,
    'Suggest 15 other search phrases people in this country type into the App Store to find an app like this.',
    'Short phrases of 1 to 3 words, lower case, one per line, no numbering, no explanations, none from the list above.',
  ].join('\n');
}

/** An OpenAI-compatible chat call (PARALLAX_LLM_URL, _KEY, _MODEL, _HOST), as in the app's lib/llm.ts. */
export function llmFromEnv(env = process.env) {
  if (!env.PARALLAX_LLM_URL) return null;
  return (prompt) => new Promise((resolve, reject) => {
    const target = new URL(env.PARALLAX_LLM_URL);
    const body = JSON.stringify({ model: env.PARALLAX_LLM_MODEL || undefined, messages: [{ role: 'user', content: prompt }], max_tokens: 220, temperature: 0.5, chat_template_kwargs: { enable_thinking: false } });
    const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) };
    if (env.PARALLAX_LLM_KEY) headers.Authorization = `Bearer ${env.PARALLAX_LLM_KEY}`;
    if (env.PARALLAX_LLM_HOST) headers.Host = env.PARALLAX_LLM_HOST;
    const req = (target.protocol === 'https:' ? https : http).request(target, { method: 'POST', headers, timeout: 600_000 }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode >= 300) return reject(new Error(`language model answered ${res.statusCode}`));
        try { resolve(JSON.parse(data).choices?.[0]?.message?.content ?? ''); } catch (e) { reject(e); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('language model timed out')));
    req.on('error', reject);
    req.end(body);
  });
}

/** Ideas per country from the model, kept only after the store has been asked about each. */
export async function collectIdeas(db, plan, { llm, hints, search, now = () => new Date(), log = () => {} }) {
  const summary = { asked: 0, kept: 0, failed: 0 };
  if (!llm) return summary;
  for (const country of plan.countries) {
    const followed = plan.queries.filter((q) => !q.countries || q.countries.includes(country)).map((q) => q.term);
    const { rows: leaders } = await db.query(
      `SELECT p.name FROM parallax.search_age s JOIN parallax.store_position p ON p.search_id = s.id AND p.position <= 3
       WHERE s.subject = $1 AND s.country = $2 AND s.age = 1 GROUP BY p.name ORDER BY count(*) DESC LIMIT 8`, [plan.subject, country]);
    const { rows: known } = await db.query(
      `SELECT term FROM parallax.tracked_query WHERE subject = $1 UNION SELECT term FROM parallax.keyword_idea WHERE subject = $1 AND country = $2`,
      [plan.subject, country]);
    const skip = new Set(known.map((r) => r.term));
    let answer;
    try {
      answer = await llm(ideaPrompt({ name: plan.name, country, followed, competitors: leaders.map((r) => r.name) }));
    } catch (error) {
      summary.failed++;
      log(`ideas ${country}: ${error.message}`);
      continue;
    }
    for (const term of candidates(answer).filter((t) => !skip.has(t)).slice(0, 15)) {
      summary.asked++;
      const list = await hints(term, country);
      const inHints = list.some((h) => h === term || h.startsWith(`${term} `));
      const found = await search(term, country);
      if (!found.length) continue;
      await db.query(
        `INSERT INTO parallax.keyword_idea (subject, country, term, source, results, top_apps, in_hints, created_at)
         VALUES ($1, $2, $3, 'llm', $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
        [plan.subject, country, term, found.length, found.slice(0, 3).map((a) => a.trackName), inHints, now().toISOString()]);
      summary.kept++;
    }
    log(`ideas ${country}: done`);
  }
  return summary;
}

export async function researchRequested(db, subject) {
  const { rows } = await db.query('DELETE FROM parallax.research_request WHERE subject = $1 RETURNING 1', [subject]);
  return rows.length > 0;
}
