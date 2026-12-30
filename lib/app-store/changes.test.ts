import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { changeFeed, reviewPulse } from "./changes";

const schema = readFileSync(join(__dirname, "../../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) => ({ $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows }) as never;

describe("change feed", { timeout: 30_000 }, () => {
  it("merges versions, top-10 moves and Google Play updates, one version per app", async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    const q = (sql: string, p: unknown[] = []) => pg.query(sql, p);
    await q(`INSERT INTO parallax.subject (id, name, countries) VALUES ('p', 'P', '{de,pl}')`);
    await q(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('p', 'tracker')`);
    for (const c of ["de", "pl"]) {
      await q(`INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ('p', 'apple-search-api', $1, 1, 'auto')`, [c]);
      await q(`INSERT INTO parallax.app_version VALUES ('apple-search-api', $1, 1, '2.0', now() - interval '2 days', 'Dark mode', now())`, [c]);
      await q(`INSERT INTO parallax.app_snapshot (source, country, app_id, observed_on, observed_at, name) VALUES ('apple-search-api', $1, 1, current_date, now(), 'Rival')`, [c]);
    }
    const search = `INSERT INTO parallax.store_search (subject, source, country, term, observed_on, observed_at, status, result_count)
                    VALUES ('p', 'apple-search-api', 'de', 'tracker', $1, $2, 'ok', 2) RETURNING id`;
    const before = (await q(search, [new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), new Date(Date.now() - 86_400_000).toISOString()])).rows[0] as { id: number };
    const now = (await q(search, [new Date().toISOString().slice(0, 10), new Date().toISOString()])).rows[0] as { id: number };
    await q(`INSERT INTO parallax.store_position VALUES ($1, 1, 1, 'Rival', 4.5, 10), ($1, 2, 2, 'Old', 4, 5)`, [before.id]);
    await q(`INSERT INTO parallax.store_position VALUES ($1, 1, 3, 'Newcomer', 4.8, 3), ($1, 2, 1, 'Rival', 4.5, 10)`, [now.id]);
    await q(`INSERT INTO parallax.play_app (subject, country, package, origin) VALUES ('p', 'de', 'com.rival.app', 'manual')`);
    await q(`INSERT INTO parallax.play_update VALUES ('de', 'com.rival.app', now() - interval '1 day', '2.0', 'Charts', now())`);
    const feed = await changeFeed(adapter(pg), "p");
    expect(feed.map((c) => [c.kind, c.app, c.title]).sort()).toEqual([
      ["entered", "Newcomer", "tracker"],
      ["left", "Old", "tracker"],
      ["play-update", "com.rival.app", "2.0"],
      ["version", "Rival", "2.0"],
    ]);
    const pulse = await reviewPulse(adapter(pg), "p");
    expect(pulse).toMatchObject({ reviews7: 0, reviewsPrev7: 0 });
    expect(pulse!.reviewsDaily).toHaveLength(30);
  });
});
