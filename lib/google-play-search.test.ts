import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { playAppOptions, playDifficulty, playQueriesFor, playSearchReady, playStrongest, playTopFor } from "./google-play-search";
import { countryGrid, dateGrid, visibility, visibilityByApp } from "./app-store/performance";

const schema = readFileSync(join(__dirname, "../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) => ({ $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows }) as never;

async function setup() {
  const pg = new PGlite();
  await pg.exec(schema);
  await pg.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'S', '{de}')`);
  await pg.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('s', 'dividenden'), ('s', 'gone')`);
  await pg.query(`INSERT INTO parallax.tracked_query (subject, term, importance) VALUES ('s', 'immobilienwert', 'exploratory')`);
  await pg.query(`UPDATE parallax.tracked_query SET active = false WHERE term = 'gone'`);
  const read = async (term: string, day: string, packages: string[]) => {
    const { rows } = await pg.query<{ id: number }>(
      `INSERT INTO parallax.play_search (subject, country, term, observed_on, observed_at, status, result_count)
       VALUES ('s', 'de', $1, $2, now(), 'ok', $3) RETURNING id`, [term, day, packages.length]);
    for (const [i, p] of packages.entries()) {
      await pg.query(`INSERT INTO parallax.play_search_position VALUES ($1, $2, $3, $4, 4.5)`, [rows[0].id, i + 1, p, `Name ${p}`]);
    }
  };
  await read("dividenden", "2026-12-28", ["a", "b", "ours"]);
  await read("dividenden", "2026-12-29", ["c", "a", "b", "ours"]);
  await read("gone", "2026-12-29", ["a"]);
  await read("immobilienwert", "2026-12-29", ["x"]);
  await pg.query(`INSERT INTO parallax.app_icon VALUES ('google-play', 'c', 'https://play.example/c=s64', now())`);
  return adapter(pg);
}

describe("playDifficulty", () => {
  it("reads the stars of the first ten and how full the first page is", () => {
    expect(playDifficulty([], 0)).toBe(0);
    expect(playDifficulty(Array(10).fill(5), 30)).toBe(100);
    expect(playDifficulty(Array(10).fill(3), 30)).toBe(40);
    expect(playDifficulty([4, null], 15)).toBe(Math.round(100 * (0.6 * 0.25 + 0.4 * 0.5)));
  });
});

describe("Google Play search", { timeout: 30_000 }, () => {
  it("lists the latest reading of followed queries with our position and newcomers", async () => {
    const db = await setup();
    expect(await playSearchReady(db)).toBe(true);
    const list = await playQueriesFor(db, "s", "de", "ours");
    expect(list.map((q) => q.term)).toEqual(["dividenden", "immobilienwert"]);
    expect(list[0]).toMatchObject({ observedOn: "2026-12-29", results: 4, ownPosition: 4, difficulty: playDifficulty([4.5, 4.5, 4.5, 4.5], 4) });
    expect(list[0].leaders.map((a) => a.package)).toEqual(["c", "a", "b", "ours"]);
    expect(list[0].newInTop10).toEqual([{ package: "c", name: "Name c", icon: "https://play.example/c=s64" }]);
    expect(list[0].leaders.map((a) => a.icon)).toEqual(["https://play.example/c=s64", null, null, null]);
    expect(list[1].newInTop10).toBeNull();
  });

  it("ranks competitors by non-exploratory queries, without our own app", async () => {
    const strongest = await playStrongest(await setup(), "s", "de", "ours");
    expect(strongest.map((s) => s.package)).toEqual(["c", "a", "b"]);
  });

  it("gives a query's top 10 with changes, and the followed apps for the picker", async () => {
    const db = await setup();
    const top = await playTopFor(db, "s", "de", "dividenden", "ours");
    expect(top.map((a) => [a.package, a.change, a.own])).toEqual([["c", "new", false], ["a", -1, false], ["b", -1, false], ["ours", -1, true]]);
    expect(top[0].icon).toBe("https://play.example/c=s64");
    expect(await playAppOptions(db, "s", "de", "ours")).toEqual([]);
  });

  it("draws Google Play grids and visibility with the App Store's functions", async () => {
    const db = await setup();
    const grid = await dateGrid(db, "s", "de", "a", 3650, "google-play");
    expect(grid.columns).toEqual(["2026-12-28", "2026-12-29"]);
    expect(grid.rows.find((r) => r.term === "dividenden")?.cells).toEqual([1, 2]);
    const byCountry = await countryGrid(db, "s", ["de"], "c", "google-play");
    expect(byCountry.rows.find((r) => r.term === "dividenden")?.cells).toEqual([1]);
    const v = await visibilityByApp(db, "s", "de", ["c", "x"], "google-play");
    expect(v.get("c")).toBe(visibility([1, null]));
    expect(v.get("x")).toBe(visibility([null, 1]));
  });
});
