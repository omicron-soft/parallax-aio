import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { searchApps } from "./search-apps";
import { visibility } from "./performance";
import { DEFAULT_ESTIMATE } from "@/lib/estimate/model";

const schema = readFileSync(join(__dirname, "../../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) => ({ $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows }) as never;

async function setup() {
  const pg = new PGlite();
  await pg.exec(schema);
  await pg.query(`INSERT INTO parallax.subject (id, name, countries, play_package) VALUES ('s', 'S', '{de}', 'com.ours')`);
  await pg.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('s', 'a'), ('s', 'b')`);
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const read = async (term: string, day: string, apps: number[]) => {
    const { rows } = await pg.query<{ id: number }>(
      `INSERT INTO parallax.store_search (subject, source, country, term, observed_on, observed_at, status, result_count)
       VALUES ('s', 'apple-search-api', 'de', $1, $2, now(), 'ok', $3) RETURNING id`, [term, day, apps.length]);
    for (const [i, app] of apps.entries()) await pg.query(`INSERT INTO parallax.store_position VALUES ($1, $2, $3, $4, 4.5, 100)`, [rows[0].id, i + 1, app, `App ${app}`]);
  };
  // App 1 climbs from #12 to #1 in "a"; app 2 is #2 in both; app 9 is followed but never in the results.
  await read("a", yesterday, [5, 2, 6, 7, 8, 10, 11, 13, 14, 15, 16, 1]);
  await read("a", today, [1, 2]);
  await read("b", today, [2]);
  await pg.query(`INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ('s', 'apple-search-api', 'de', 9, 'manual')`);
  return adapter(pg);
}

describe("searchApps", { timeout: 30_000 }, () => {
  it("lists the apps in our top 10s plus the followed ones, with visibility, ranks, moves and trend", async () => {
    const apps = await searchApps(await setup(), "s", "de", "app-store", DEFAULT_ESTIMATE);
    const by = new Map(apps.map((a) => [a.id, a]));
    expect(apps[0].id).toBe("2");
    expect(by.get("2")).toMatchObject({ inTop10: 2, inTop3: 2, averagePosition: 1.5, visibility: visibility([2, 1]), bigMoves: 0, followed: null });
    expect(by.get("1")).toMatchObject({ inTop10: 1, inTop3: 1, averagePosition: 1, visibility: visibility([1, null]), bigMoves: 1 });
    // Trend over "a" only, the query read on both days: app 1 from #12 (10 points) to #1 (100).
    expect(by.get("1")!.trend).toEqual([10, 100]);
    expect(by.get("9")).toMatchObject({ inTop10: 0, visibility: 0, followed: "manual", averagePosition: null });
    // Apps only in an earlier reading are not in the list.
    expect(by.has("5")).toBe(false);
  });
});
