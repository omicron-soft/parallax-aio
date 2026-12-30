import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { playCard, playLive } from "./google-play-card";

const schema = readFileSync(join(__dirname, "../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) => ({ $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows }) as never;

describe("Google Play card", { timeout: 30_000 }, () => {
  it("brings together snapshots, updates and search positions of one package in one country", async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    await pg.query(`INSERT INTO parallax.subject (id, name, countries) VALUES ('s', 'S', '{de}')`);
    await pg.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('s', 'dividenden')`);
    await pg.query(`INSERT INTO parallax.play_app (subject, country, package, origin) VALUES ('s', 'de', 'com.example.app', 'manual')`);
    for (const [day, ratings] of [["2026-12-28", 100], ["2026-12-29", 120]] as const) {
      await pg.query(
        `INSERT INTO parallax.play_snapshot (country, package, observed_on, observed_at, name, developer, score, ratings, installs, version, screenshots)
         VALUES ('de', 'com.example.app', $1, now(), 'Example', 'Dev', 4.4, $2, '10.000+', '2.0', '["s1"]')`, [day, ratings]);
    }
    await pg.query(`INSERT INTO parallax.play_update VALUES ('de', 'com.example.app', '2026-12-20', '2.0', 'Faster', now())`);
    const { rows } = await pg.query<{ id: number }>(`INSERT INTO parallax.play_search (subject, country, term, observed_on, observed_at, status, result_count)
      VALUES ('s', 'de', 'dividenden', '2026-12-29', now(), 'ok', 12) RETURNING id`);
    await pg.query(`INSERT INTO parallax.play_search_position VALUES ($1, 3, 'com.example.app', 'Example', 4.4)`, [rows[0].id]);
    const card = await playCard(adapter(pg), "s", "de", "com.example.app");
    expect(card.followed).toEqual({ origin: "manual", active: true });
    expect(card.snapshot).toMatchObject({ name: "Example", ratings: 120, score: 4.4, installs: "10.000+", screenshots: ["s1"], observedOn: "2026-12-29" });
    expect(card.history.map((h) => h.ratings)).toEqual([100, 120]);
    expect(card.updates).toEqual([{ updatedAt: expect.any(Date), version: "2.0", notes: "Faster" }]);
    expect(card.positions).toEqual([{ term: "dividenden", position: 3, results: 12 }]);
  });

  it("reads a page live, and returns nothing for a 404", async () => {
    const block = (data: unknown) => `<script>AF_initDataCallback({key: 'ds:5', hash: '1', data:${JSON.stringify(data)}, sideChannel: {}});</script>`;
    const app: unknown[] = [];
    app[0] = ["Live App"];
    app[68] = ["Live Dev"];
    app[13] = ["1,000+", 1000];
    const html = `<html>${block([null, [null, null, app]])}</html>`;
    const ok = (async () => new Response(html)) as typeof fetch;
    expect(await playLive("com.live.app", "de", ok)).toMatchObject({ name: "Live App", developer: "Live Dev", installs: "1,000+" });
    expect(await playLive("com.none", "de", (async () => new Response("", { status: 404 })) as typeof fetch)).toBeNull();
  });
});
