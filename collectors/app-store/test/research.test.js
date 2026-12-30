import assert from 'node:assert/strict';
import { test } from 'node:test';
import { candidates, collectIdeas, ideaPrompt, popularity, scorePopularity } from '../src/research.js';
import { openDb } from '../src/db.js';

test('popularity: fewer letters and a higher place mean more popular; never offered means 5', async () => {
  const hints = async (prefix) => ({ d: ['dividend tracker', 'dkb'], di: ['dividend tracker'], p: ['paypal'], po: ['pokemon', 'portfolio tracker'] }[prefix] ?? []);
  assert.deepEqual(await popularity('dividend tracker', 'de', hints), { popularity: 100, prefixLen: 1, hintRank: 0 });
  const p = await popularity('portfolio tracker', 'de', hints);
  assert.equal(p.prefixLen, 2);
  assert.ok(p.popularity < 100 && p.popularity > 80);
  assert.deepEqual(await popularity('zzz app', 'de', hints), { popularity: 5, prefixLen: null, hintRank: null });
});

test('reads candidates from a model answer', () => {
  assert.deepEqual(candidates('1. Aktien Portfolio\n- dividenden kalender\n• "ETF Sparplan"\nHere are some ideas:\naktien portfolio'), ['aktien portfolio', 'dividenden kalender', 'etf sparplan']);
  assert.match(ideaPrompt({ name: 'App', country: 'pl', followed: ['akcje'], competitors: [] }), /Polish/);
});

test('keeps only ideas the store knows, with their crowding, and skips what is followed', async (t) => {
  const db = await openDb({ dir: 'memory://' });
  t.after(() => db.close());
  await db.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'App', '{de}')`);
  await db.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('s', 'aktien portfolio')`);
  const plan = { subject: 's', name: 'App', countries: ['de'], queries: [{ term: 'aktien portfolio' }] };
  const llm = async () => 'aktien portfolio\ndividenden kalender\nnonsense phrase';
  const hints = async (term) => (term === 'dividenden kalender' ? ['dividenden kalender app'] : []);
  const search = async (term) => (term === 'dividenden kalender' ? [{ trackName: 'A' }, { trackName: 'B' }] : []);
  const summary = await collectIdeas(db, plan, { llm, hints, search });
  assert.deepEqual(summary, { asked: 2, kept: 1, failed: 0 });
  const { rows } = await db.query('SELECT term, results, top_apps, in_hints FROM parallax.keyword_idea');
  assert.deepEqual(rows, [{ term: 'dividenden kalender', results: 2, top_apps: ['A', 'B'], in_hints: true }]);
  await scorePopularity(db, plan, async () => ['aktien portfolio']);
  const { rows: m } = await db.query('SELECT popularity, prefix_len FROM parallax.query_metric');
  assert.deepEqual(m, [{ popularity: 100, prefix_len: 1 }]);
});

test('onlyMissing scores just the new pairs, at most `limit` a run', async (t) => {
  const db = await openDb({ dir: 'memory://' });
  t.after(() => db.close());
  await db.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'App', '{de,pl}')`);
  await db.query(`INSERT INTO parallax.query_metric VALUES ('s', 'de', 'old', '2026-12-01', 40, 3, 0)`);
  const plan = { subject: 's', name: 'App', countries: ['de', 'pl'], queries: [{ term: 'old' }, { term: 'new' }] };
  const asked = [];
  const hints = async (prefix, country) => { asked.push(`${country} ${prefix}`); return []; };
  const first = await scorePopularity(db, plan, hints, { onlyMissing: true, limit: 2 });
  assert.equal(first, 2);
  assert.ok(!asked.some((a) => a.startsWith('de o')), 'the scored pair is not asked again');
  const second = await scorePopularity(db, plan, hints, { onlyMissing: true, limit: 2 });
  assert.equal(second, 1);
  assert.equal(await scorePopularity(db, plan, hints, { onlyMissing: true, limit: 2 }), 0);
  const { rows } = await db.query(`SELECT country, term, popularity FROM parallax.query_metric ORDER BY country, term`);
  assert.deepEqual(rows, [
    { country: 'de', term: 'new', popularity: 5 }, { country: 'de', term: 'old', popularity: 40 },
    { country: 'pl', term: 'new', popularity: 5 }, { country: 'pl', term: 'old', popularity: 5 },
  ]);
});
