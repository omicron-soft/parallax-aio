import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { addQuery, appStoreHints, checkTerm, dismissedIdeas, ideasFromCompetitors, markIdea, normaliseTerm, normaliseTopic, removeQuery, restoreQuery, setTopic, topicMatrix, trackedQueries } from "./keywords";

const schema = readFileSync(join(__dirname, "../../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) =>
  ({
    $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows,
    $executeRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).affectedRows ?? 0,
  }) as never;

async function setup() {
  const pg = new PGlite();
  await pg.exec(schema);
  await pg.query(`INSERT INTO parallax.subject VALUES ('app', 'App', '{de,pl}', now())`);
  await pg.query(`INSERT INTO parallax.tracked_query (subject, term, origin) VALUES ('app', 'habit tracker', 'config')`);
  const { rows } = await pg.query<{ id: number }>(
    `INSERT INTO parallax.store_search (subject, source, country, term, observed_on, observed_at, status, result_count)
     VALUES ('app', 'apple-search-api', 'de', 'habit tracker', '2026-12-28', now(), 'ok', 3) RETURNING id`);
  for (const [pos, id, name] of [[1, 1, "Streaks Habit Tracker"], [2, 2, "Habit Tracker Daily"], [3, 3, "Daily Planner Pro"]] as const) {
    await pg.query(`INSERT INTO parallax.store_position VALUES ($1, $2, $3, $4, 4.5, 10)`, [rows[0].id, pos, id, name]);
  }
  return { db: adapter(pg), pg };
}

describe("keywords", { timeout: 30_000 }, () => {
  it("normalises terms", () => {
    expect(normaliseTerm("  Habit   TRACKER ")).toBe("habit tracker");
    expect(normaliseTerm("x")).toBeNull();
  });

  it("adds, lists and removes queries without losing history", async () => {
    const { db } = await setup();
    await addQuery(db, "app", "daily planner", ["pl"]);
    let list = await trackedQueries(db, "app", "de");
    expect(list.map((q) => [q.term, q.countries, q.results, q.leader])).toEqual([
      ["daily planner", ["pl"], null, null],
      ["habit tracker", null, 3, "Streaks Habit Tracker"],
    ]);
    await removeQuery(db, "app", "habit tracker");
    list = await trackedQueries(db, "app", "de");
    expect(list.find((q) => q.term === "habit tracker")).toMatchObject({ active: false, results: 3 });
    await addQuery(db, "app", "habit tracker", []);
    expect((await trackedQueries(db, "app", "de")).find((q) => q.term === "habit tracker")).toMatchObject({ active: true, countries: null });
  });

  it("suggests words shared by competitors' names that we do not track", async () => {
    const { db } = await setup();
    const ideas = await ideasFromCompetitors(db, "app", "de");
    expect(ideas.map((i) => i.term)).toEqual(["daily", "habit", "tracker"]);
  });

  it("reads App Store hints and checks a term", async () => {
    const plist = `<plist><dict><key>hints</key><array><dict><key>term</key><string>Habit Tracker</string></dict>
      <dict><key>term</key><string>habit &amp; goal</string></dict></array></dict></plist>`;
    let sentHeader = "";
    const hints = await appStoreHints("habit", "de", (async (_u: URL, init?: RequestInit) => {
      sentHeader = (init?.headers as Record<string, string>)["X-Apple-Store-Front"];
      return new Response(plist);
    }) as typeof fetch);
    expect(hints).toEqual(["habit tracker", "habit & goal"]);
    expect(sentHeader).toBe("143443-1,29");
    expect(await appStoreHints("habit", "zz")).toEqual([]);
    const check = await checkTerm("habit", "de", (async () => Response.json({ results: [{ trackName: "A" }, { trackName: "B" }] })) as typeof fetch);
    expect(check).toEqual({ term: "habit", country: "de", results: 2, top: ["A", "B"] });
  });
});

describe("topics", { timeout: 30_000 }, () => {
  it("groups translations into one topic and shows each country's coverage", async () => {
    const { db } = await setup();
    await addQuery(db, "app", "gewohnheiten", ["de"]);
    await addQuery(db, "app", "nawyki", ["pl"]);
    expect(normaliseTopic("  Habit   Tracking ")).toBe("habit tracking");
    expect(normaliseTopic("   ")).toBeNull();
    for (const term of ["habit tracker", "gewohnheiten", "nawyki"]) await setTopic(db, "app", term, "habit tracking");
    const list = await trackedQueries(db, "app", "de");
    expect(list.map((q) => [q.term, q.topic])).toEqual([
      ["gewohnheiten", "habit tracking"],
      ["habit tracker", "habit tracking"],
      ["nawyki", "habit tracking"],
    ]);
    const [row] = await topicMatrix(db, "app", ["de", "pl"]);
    expect(row.topic).toBe("habit tracking");
    // habit tracker is read in DE (3 results) and not yet in PL; each country gets its own language's query.
    expect(row.byCountry.de.map((c) => [c.term, c.results])).toEqual([["gewohnheiten", null], ["habit tracker", 3]]);
    expect(row.byCountry.pl.map((c) => c.term)).toEqual(["nawyki"]);
    // Setting the topic to the term itself, or none, makes it its own topic again.
    await setTopic(db, "app", "nawyki", "nawyki");
    await setTopic(db, "app", "gewohnheiten", null);
    expect((await topicMatrix(db, "app", ["de", "pl"])).map((r) => r.topic)).toEqual(["gewohnheiten", "habit tracking", "nawyki"]);
  });

  it("brings back a removed query and a dismissed idea", async () => {
    const { db, pg } = await setup();
    await removeQuery(db, "app", "habit tracker");
    await restoreQuery(db, "app", "habit tracker");
    expect((await trackedQueries(db, "app", "de"))[0].active).toBe(true);
    await pg.query(`INSERT INTO parallax.keyword_idea (subject, country, term, source) VALUES ('app', 'de', 'streak', 'llm')`);
    await markIdea(db, "app", "de", "streak", "dismissed");
    expect(await dismissedIdeas(db, "app", "de")).toEqual(["streak"]);
    await markIdea(db, "app", "de", "streak", "new");
    expect(await dismissedIdeas(db, "app", "de")).toEqual([]);
  });
});

describe("keyword research", { timeout: 30_000 }, () => {
  it("weighs opportunity by popularity, difficulty and importance", async () => {
    const { opportunity } = await import("./keywords");
    expect(opportunity(80, 25, "core")).toBe(60);
    expect(opportunity(80, 25, "exploratory")).toBe(30);
    expect(opportunity(null, 25, "core")).toBeNull();
  });

  it("scores difficulty from the top 10 and lists checked ideas until added or dismissed", async () => {
    const { db, pg } = await setup();
    const { keywordIdeas, markIdea, setImportance, trackedQueries } = await import("./keywords");
    await pg.query(`INSERT INTO parallax.query_metric VALUES ('app', 'de', 'habit tracker', '2026-12-28', 70, 2, 0)`);
    await setImportance(db, "app", "habit tracker", "core");
    const [q] = await trackedQueries(db, "app", "de");
    expect(q).toMatchObject({ importance: "core", popularity: 70 });
    expect(q.difficulty).toBeGreaterThan(0);
    expect(q.opportunity).toBe(Math.round(70 * (1 - q.difficulty! / 100)));
    await pg.query(`INSERT INTO parallax.keyword_idea (subject, country, term, source, results, top_apps, in_hints) VALUES
      ('app', 'de', 'streak app', 'llm', 120, '{A}', true), ('app', 'de', 'odd phrase', 'llm', 3, '{B}', false)`);
    expect((await keywordIdeas(db, "app", "de")).map((i) => i.term)).toEqual(["streak app", "odd phrase"]);
    await markIdea(db, "app", "de", "odd phrase", "dismissed");
    expect((await keywordIdeas(db, "app", "de")).map((i) => i.term)).toEqual(["streak app"]);
  });
});
