import type { PrismaClient } from "@prisma/client";
import { SOURCE } from "./queries";

/**
 * The search queries a product follows (table parallax.tracked_query, read by
 * the collector every 10 minutes when due), and ideas for new ones.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

export function normaliseTerm(input: string): string | null {
  const term = input.replace(/\s+/g, " ").trim().toLowerCase();
  return term.length >= 2 && term.length <= 100 ? term : null;
}

export type Importance = "core" | "secondary" | "exploratory";
export const IMPORTANCE: Importance[] = ["core", "secondary", "exploratory"];
const WEIGHT: Record<Importance, number> = { core: 1, secondary: 0.75, exploratory: 0.5 };

/**
 * Opportunity 0–100: popular, not too hard, and important to the project.
 * null until the weekly research has scored the query's popularity.
 */
export function opportunity(popularity: number | null, difficulty: number | null, importance: Importance): number | null {
  if (popularity === null || difficulty === null) return null;
  return Math.round(popularity * (1 - difficulty / 100) * WEIGHT[importance]);
}

export type TrackedQuery = {
  term: string;
  /** Queries with the same topic say the same thing, often in other languages; the term itself when none is set. */
  topic: string;
  /** The topic a person set, or null: only then does the query belong to a group. */
  topicSet: string | null;
  importance: Importance;
  /** 5–100 from the App Store's autocomplete (lib: collectors/app-store/src/research.js); null until scored. */
  popularity: number | null;
  /** 0–100 from the strength of the top 10 (their rating counts) and how many apps the search returns. */
  difficulty: number | null;
  opportunity: number | null;
  /** null: every country of the product. */
  countries: string[] | null;
  active: boolean;
  addedAt: Date;
  /** Latest reading in the chosen country, if the query is collected there. */
  observedOn: string | null;
  results: number | null;
  ownPosition: number | null;
  leader: string | null;
  leaderId: string | null;
  leaderIcon: string | null;
};

export async function trackedQueries(db: Db, subject: string, country: string): Promise<TrackedQuery[]> {
  const result = await rows(
    db,
    `SELECT q.term, coalesce(q.topic, q.term) AS topic, q.topic AS topic_set, q.countries, q.active, q.added_at, q.importance, s.observed_on::text AS observed_on, s.result_count,
       (SELECT m.popularity FROM parallax.query_metric m WHERE m.subject = q.subject AND m.country = $3 AND m.term = q.term) AS popularity,
       (SELECT round(100 * (0.7 * avg(least(1, ln(coalesce(p.rating_count, 0) + 1) / ln(100000))) + 0.3 * least(1, s.result_count / 200.0)))
          FROM parallax.store_position p WHERE p.search_id = s.id AND p.position <= 10) AS difficulty,
       (SELECT min(p.position) FROM parallax.store_position p WHERE p.search_id = s.id
          AND p.app_id IN (SELECT app_id FROM parallax.own_app o WHERE o.subject = $1 AND o.source = $2)) AS own_position,
       (SELECT p.name FROM parallax.store_position p WHERE p.search_id = s.id AND p.position = 1) AS leader,
       (SELECT p.app_id::text FROM parallax.store_position p WHERE p.search_id = s.id AND p.position = 1) AS leader_id,
       (SELECT i.icon_url FROM parallax.store_position p JOIN parallax.app_icon i ON i.store = 'app-store' AND i.app = p.app_id::text
          WHERE p.search_id = s.id AND p.position = 1) AS leader_icon
     FROM parallax.tracked_query q
     LEFT JOIN parallax.search_age s ON s.subject = q.subject AND s.source = $2 AND s.country = $3 AND s.term = q.term AND s.age = 1
     WHERE q.subject = $1
     ORDER BY q.active DESC, q.term`,
    subject,
    SOURCE,
    country
  );
  return result.map((r) => {
    const importance = (r.importance as Importance) ?? "secondary";
    const popularity = r.popularity === null || r.popularity === undefined ? null : Number(r.popularity);
    const difficulty = r.difficulty === null || r.difficulty === undefined ? null : Number(r.difficulty);
    return {
    term: String(r.term),
    topic: String(r.topic),
    topicSet: (r.topic_set as string | null) ?? null,
    importance,
    popularity,
    difficulty,
    opportunity: opportunity(popularity, difficulty, importance),
    countries: (r.countries as string[] | null) ?? null,
    active: Boolean(r.active),
    addedAt: r.added_at as Date,
    observedOn: (r.observed_on as string | null) ?? null,
    results: r.result_count === null || r.result_count === undefined ? null : Number(r.result_count),
    ownPosition: r.own_position === null || r.own_position === undefined ? null : Number(r.own_position),
    leader: (r.leader as string | null) ?? null,
    leaderId: (r.leader_id as string | null) ?? null,
    leaderIcon: (r.leader_icon as string | null) ?? null,
    };
  });
}

/** A topic name as people type it: trimmed, single spaces, lower case, at most 60 characters. Empty: none. */
export function normaliseTopic(raw: string): string | null {
  const topic = raw.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 60).trim();
  return topic || null;
}

/** Puts a query into a topic, kept as typed even when it reads like the query itself; null: no topic. */
export async function setTopic(db: Db, subject: string, term: string, topic: string | null): Promise<void> {
  await db.$executeRawUnsafe(
    `UPDATE parallax.tracked_query SET topic = $3::text WHERE subject = $1 AND term = $2`,
    subject,
    term,
    topic
  );
}

export type TopicCell = { term: string; results: number | null; ownPosition: number | null };
export type TopicRow = { topic: string; byCountry: Record<string, TopicCell[]> };

/**
 * Every topic against every country: which followed queries cover it there, with
 * their latest results and our position. An empty country is a gap: nothing
 * followed for that topic in its language.
 */
export async function topicMatrix(db: Db, subject: string, countries: string[]): Promise<TopicRow[]> {
  const result = await rows(
    db,
    `SELECT q.term, coalesce(q.topic, q.term) AS topic, q.countries, s.country, s.result_count,
       (SELECT min(p.position) FROM parallax.store_position p WHERE p.search_id = s.id
          AND p.app_id IN (SELECT app_id FROM parallax.own_app o WHERE o.subject = $1 AND o.source = $2)) AS own_position
     FROM parallax.tracked_query q
     LEFT JOIN parallax.search_age s ON s.subject = q.subject AND s.source = $2 AND s.term = q.term AND s.age = 1
     WHERE q.subject = $1 AND q.active
     ORDER BY 2, q.term`,
    subject,
    SOURCE
  );
  return groupTopics(result, countries);
}

/**
 * Rows of followed queries with their latest reading per country (term, topic, countries,
 * country, result_count, own_position), grouped into topics by country.
 */
export function groupTopics(result: Record<string, unknown>[], countries: string[]): TopicRow[] {
  const topics = new Map<string, TopicRow>();
  for (const r of result) {
    const topic = String(r.topic);
    const row = topics.get(topic) ?? { topic, byCountry: Object.fromEntries(countries.map((c) => [c, [] as TopicCell[]])) };
    topics.set(topic, row);
    const limited = (r.countries as string[] | null) ?? null;
    const term = String(r.term);
    // Not read yet: the query still covers every country it is followed in.
    const targets = r.country ? [String(r.country)] : (limited ?? countries);
    for (const c of targets) {
      if (!row.byCountry[c] || (limited && !limited.includes(c)) || row.byCountry[c].some((x) => x.term === term)) continue;
      row.byCountry[c].push({
        term,
        results: r.country ? Number(r.result_count) : null,
        ownPosition: r.own_position === null || r.own_position === undefined ? null : Number(r.own_position),
      });
    }
  }
  // Topics with more queries first: those are the ones grouped on purpose.
  return [...topics.values()].sort((a, b) => {
    const n = (t: TopicRow) => new Set(Object.values(t.byCountry).flat().map((x) => x.term)).size;
    return n(b) - n(a) || a.topic.localeCompare(b.topic);
  });
}

export async function setImportance(db: Db, subject: string, term: string, importance: Importance): Promise<void> {
  await db.$executeRawUnsafe(`UPDATE parallax.tracked_query SET importance = $3 WHERE subject = $1 AND term = $2`, subject, term, importance);
}

export type KeywordIdea = { term: string; results: number | null; topApps: string[]; inHints: boolean; createdAt: Date };

/** Checked ideas from the weekly research that nobody has added or dismissed yet. */
export async function keywordIdeas(db: Db, subject: string, country: string): Promise<KeywordIdea[]> {
  const [ready] = await rows(db, `SELECT to_regclass('parallax.keyword_idea') IS NOT NULL AS ready`);
  if (!ready?.ready) return [];
  const result = await rows(
    db,
    `SELECT term, results, top_apps, in_hints, created_at FROM parallax.keyword_idea
     WHERE subject = $1 AND country = $2 AND status = 'new'
       AND term NOT IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)
     ORDER BY in_hints DESC, results DESC NULLS LAST, term LIMIT 40`,
    subject,
    country
  );
  return result.map((r) => ({
    term: String(r.term),
    results: r.results === null ? null : Number(r.results),
    topApps: (r.top_apps as string[]) ?? [],
    inHints: Boolean(r.in_hints),
    createdAt: r.created_at as Date,
  }));
}

/** Ideas dismissed in a country, newest first, so one can be brought back. */
export async function dismissedIdeas(db: Db, subject: string, country: string): Promise<string[]> {
  const [ready] = await rows(db, `SELECT to_regclass('parallax.keyword_idea') IS NOT NULL AS ready`);
  if (!ready?.ready) return [];
  const result = await rows(
    db,
    `SELECT term FROM parallax.keyword_idea WHERE subject = $1 AND country = $2 AND status = 'dismissed' ORDER BY created_at DESC, term LIMIT 50`,
    subject,
    country
  );
  return result.map((r) => String(r.term));
}

export async function markIdea(db: Db, subject: string, country: string, term: string, status: "new" | "added" | "dismissed"): Promise<void> {
  await db.$executeRawUnsafe(`UPDATE parallax.keyword_idea SET status = $4 WHERE subject = $1 AND country = $2 AND term = $3`, subject, country, term, status);
}

/** Asks the collector to run the research at its next start (within 10 minutes). */
export async function requestResearch(db: Db, subject: string): Promise<void> {
  await db.$executeRawUnsafe(
    `INSERT INTO parallax.research_request (subject) VALUES ($1) ON CONFLICT (subject) DO UPDATE SET requested_at = now()`,
    subject
  );
}

export async function researchPending(db: Db, subject: string): Promise<Date | null> {
  const [ready] = await rows(db, `SELECT to_regclass('parallax.research_request') IS NOT NULL AS ready`);
  if (!ready?.ready) return null;
  const [r] = await rows(db, `SELECT requested_at FROM parallax.research_request WHERE subject = $1`, subject);
  return (r?.requested_at as Date | undefined) ?? null;
}

/** Adds or brings back a query. `countries` null or empty: every country of the product. */
export async function addQuery(db: Db, subject: string, term: string, countries: string[] | null): Promise<void> {
  await db.$executeRawUnsafe(
    `INSERT INTO parallax.tracked_query (subject, term, countries, origin) VALUES ($1, $2, $3::text[], 'manual')
     ON CONFLICT (subject, term) DO UPDATE SET active = true, countries = excluded.countries`,
    subject,
    term,
    countries && countries.length ? countries : null
  );
}

/** Collects a removed query again, in the countries it had. */
export async function restoreQuery(db: Db, subject: string, term: string): Promise<void> {
  await db.$executeRawUnsafe(`UPDATE parallax.tracked_query SET active = true WHERE subject = $1 AND term = $2`, subject, term);
}

/** Stops collecting a query. Its history stays. */
export async function removeQuery(db: Db, subject: string, term: string): Promise<void> {
  await db.$executeRawUnsafe(`UPDATE parallax.tracked_query SET active = false WHERE subject = $1 AND term = $2`, subject, term);
}

/** Words and two-word phrases from the names of apps in the top 10 of our queries that we do not track yet. */
export async function ideasFromCompetitors(db: Db, subject: string, country: string, limit = 20): Promise<{ term: string; apps: number }[]> {
  const names = await rows(
    db,
    `SELECT DISTINCT p.app_id, p.name FROM parallax.search_age s JOIN parallax.store_position p ON p.search_id = s.id AND p.position <= 10
     WHERE s.subject = $1 AND s.source = $2 AND s.country = $3 AND s.age = 1`,
    subject,
    SOURCE,
    country
  );
  const tracked = new Set((await rows(db, `SELECT term FROM parallax.tracked_query WHERE subject = $1`, subject)).map((r) => String(r.term)));
  const counts = new Map<string, Set<string>>();
  for (const { app_id, name } of names) {
    const words = String(name)
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && !/^\d+$/.test(w));
    const phrases = new Set([...words, ...words.slice(1).map((w, i) => `${words[i]} ${w}`)]);
    for (const p of phrases) {
      if (!counts.has(p)) counts.set(p, new Set());
      counts.get(p)!.add(String(app_id));
    }
  }
  return [...counts.entries()]
    .map(([term, apps]) => ({ term, apps: apps.size }))
    .filter((i) => i.apps >= 2 && !tracked.has(i.term))
    .sort((a, b) => b.apps - a.apps || b.term.split(" ").length - a.term.split(" ").length || a.term.localeCompare(b.term))
    .slice(0, limit);
}

/** Apple's storefront ids, which its search hints need. Public values; extend as countries are added. */
export const STOREFRONTS: Record<string, number> = {
  us: 143441, gb: 143444, de: 143443, fr: 143442, pl: 143478, es: 143454, it: 143450, nl: 143452, at: 143445,
  ch: 143459, se: 143456, no: 143457, dk: 143458, fi: 143447, ie: 143449, be: 143446, pt: 143453, cz: 143489,
  ca: 143455, au: 143460, nz: 143461, jp: 143462, br: 143503, mx: 143468, in: 143467, ua: 143492, lt: 143520,
};

/**
 * What the App Store search box suggests for a few letters, in one country. This
 * is the store's own autocomplete, an unofficial endpoint: ask it only when a
 * person asks for ideas, never on a schedule.
 */
export async function appStoreHints(term: string, country: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const storefront = STOREFRONTS[country];
  if (!storefront) return [];
  const url = new URL("https://search.itunes.apple.com/WebObjects/MZSearchHints.woa/wa/hints");
  url.search = new URLSearchParams({ clientApplication: "Software", term }).toString();
  const response = await fetchImpl(url, {
    headers: { "X-Apple-Store-Front": `${storefront}-1,29` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`App Store hints answered ${response.status}`);
  const body = await response.text();
  return [...body.matchAll(/<key>term<\/key>\s*<string>([^<]+)<\/string>/g)]
    .map((m) => m[1].replace(/&amp;/g, "&").trim().toLowerCase())
    .filter((t, i, all) => t && all.indexOf(t) === i);
}

export type TermCheck = { term: string; country: string; results: number; top: string[] };

/** How crowded a query is: how many apps Apple's public search returns (at most 200) and the first three. */
export async function checkTerm(term: string, country: string, fetchImpl: typeof fetch = fetch): Promise<TermCheck> {
  const url = new URL("https://itunes.apple.com/search");
  url.search = new URLSearchParams({ term, country, entity: "software", limit: "200" }).toString();
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`App Store search answered ${response.status}`);
  const body = (await response.json()) as { results?: { trackName?: string }[] };
  const results = body.results ?? [];
  return { term, country, results: results.length, top: results.slice(0, 3).map((r) => r.trackName ?? "") };
}
