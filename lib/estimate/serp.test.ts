import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { DEFAULT_ESTIMATE, estimateInstalls } from "./model";
import { appTrafficByTerm, installTotals, popularityFor, sumTraffic, trafficTotals } from "./serp";
import { getEstimateSettings, resetEstimateSettings, saveEstimateSettings } from "./settings";

const schema = readFileSync(join(__dirname, "../../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) =>
  ({
    $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows,
    $executeRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).affectedRows ?? 0,
  }) as never;

async function setup() {
  const pg = new PGlite();
  await pg.exec(schema);
  await pg.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'S', '{us}')`);
  await pg.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('s', 'a'), ('s', 'b')`);
  await pg.query(`INSERT INTO parallax.tracked_query (subject, term, importance) VALUES ('s', 'x', 'exploratory')`);
  await pg.query(`INSERT INTO parallax.query_metric VALUES ('s', 'us', 'a', '2026-12-29', 60, 2, 0), ('s', 'us', 'x', '2026-12-29', 90, 1, 0)`);
  for (const [term, apps] of [["a", [1, 2]], ["b", [2]], ["x", [1]]] as const) {
    const { rows } = await pg.query<{ id: number }>(
      `INSERT INTO parallax.store_search (subject, source, country, term, observed_on, observed_at, status, result_count)
       VALUES ('s', 'apple-search-api', 'us', $1, '2026-12-29', now(), 'ok', 2) RETURNING id`, [term]);
    for (const [i, app] of apps.entries()) await pg.query(`INSERT INTO parallax.store_position VALUES ($1, $2, $3, 'App', 4.5, 10)`, [rows[0].id, i + 1, app]);
  }
  return adapter(pg);
}

describe("install estimate from search readings", { timeout: 30_000 }, () => {
  it("sums each app's estimates over followed, non-exploratory queries with a popularity score", async () => {
    const db = await setup();
    expect(await popularityFor(db, "s", "us")).toEqual(new Map([["a", 60], ["x", 90]]));
    const totals = await installTotals(db, "s", "us", "app-store", DEFAULT_ESTIMATE);
    const at = (position: number) => estimateInstalls({ popularity: 60, position, rating: 4.5, country: "us", store: "app-store" }, DEFAULT_ESTIMATE)!.installs;
    // "b" has no popularity yet and "x" is exploratory: only "a" counts.
    expect(totals.get("1")).toBeCloseTo(at(1));
    expect(totals.get("2")).toBeCloseTo(at(2));
  });

  it("gives one app's estimate per query, exploratory queries included, and their sum", async () => {
    const db = await setup();
    const byTerm = await appTrafficByTerm(db, "s", "us", "app-store", "1", DEFAULT_ESTIMATE);
    // App 1: #1 in "a" (popularity 60) and #1 in exploratory "x" (90); "b" has no popularity.
    expect([...byTerm.keys()].sort()).toEqual(["a", "x"]);
    const t = sumTraffic(byTerm);
    expect(t.queries).toBe(2);
    expect(t.installs).toBeCloseTo(byTerm.get("a")!.installs + byTerm.get("x")!.installs);
    expect(t.visits).toBeGreaterThan(t.installs);
  });

  it("sums every app's traffic over followed queries, exploratory ones included", async () => {
    const db = await setup();
    const totals = await trafficTotals(db, "s", "us", "app-store", DEFAULT_ESTIMATE);
    const one = sumTraffic(await appTrafficByTerm(db, "s", "us", "app-store", "1", DEFAULT_ESTIMATE));
    expect(totals.get("1")!.visits).toBeCloseTo(one.visits);
    expect(totals.get("1")!.queries).toBe(2);
    expect(totals.get("2")!.queries).toBe(1);
  });

  it("keeps the operator's settings, made safe, and goes back to the starting values", async () => {
    const db = await setup();
    expect(await getEstimateSettings(db)).toEqual(DEFAULT_ESTIMATE);
    await saveEstimateSettings(db, { ...DEFAULT_ESTIMATE, tapShare: [40, 20, 10, 5, 4, 3, 2, 1, 1, 1], uncertainty: 3 });
    expect((await getEstimateSettings(db)).tapShare[0]).toBe(40);
    expect((await getEstimateSettings(db)).uncertainty).toBe(3);
    await resetEstimateSettings(db);
    expect(await getEstimateSettings(db)).toEqual(DEFAULT_ESTIMATE);
  });
});
