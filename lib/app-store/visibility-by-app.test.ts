import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { visibility, visibilityByApp } from "./performance";

const schema = readFileSync(join(__dirname, "../../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) => ({ $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows }) as never;

describe("visibilityByApp", { timeout: 30_000 }, () => {
  it("scores each app over the latest reading of every followed query; missing counts as not ranked", async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    await pg.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'S', '{de}')`);
    await pg.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('s', 'a'), ('s', 'b'), ('s', 'gone')`);
    await pg.query(`UPDATE parallax.tracked_query SET active = false WHERE term = 'gone'`);
    for (const [term, day, apps] of [["a", "2026-12-28", [9]], ["a", "2026-12-29", [1, 2]], ["b", "2026-12-29", [2]], ["gone", "2026-12-29", [1]]] as const) {
      const { rows } = await pg.query<{ id: number }>(
        `INSERT INTO parallax.store_search (subject, source, country, term, observed_on, observed_at, status, result_count)
         VALUES ('s', 'apple-search-api', 'de', $1, $2, now(), 'ok', 2) RETURNING id`, [term, day]);
      for (const [i, app] of apps.entries()) await pg.query(`INSERT INTO parallax.store_position VALUES ($1, $2, $3, 'App', 4.5, 10)`, [rows[0].id, i + 1, app]);
    }
    const v = await visibilityByApp(adapter(pg), "s", "de", ["1", "2", "9"]);
    // App 1: #1 in a, not in b. App 2: #2 in a, #1 in b. App 9: only in an older reading.
    expect(v.get("1")).toBe(visibility([1, null]));
    expect(v.get("2")).toBe(visibility([2, 1]));
    expect(v.get("9")).toBe(0);
  });
});
