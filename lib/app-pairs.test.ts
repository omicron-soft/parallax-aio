import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { linkPair, nameKey, pairOf, sameAppScore, suggestAppStore, suggestPlay, unlinkPair } from "./app-pairs";

const schema = readFileSync(join(__dirname, "../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) =>
  ({
    $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows,
    $executeRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).affectedRows ?? 0,
  }) as never;

async function setup() {
  const pg = new PGlite();
  await pg.exec(schema);
  await pg.query(`INSERT INTO parallax.subject (id, name, countries, app_store_id, play_package) VALUES ('s', 'S', '{de}', 111, 'com.ours.app')`);
  return { db: adapter(pg), pg };
}

describe("app pairs", { timeout: 30_000 }, () => {
  it("compares names the way two stores write them", () => {
    expect(nameKey("Glacier Analytics – Dividends")).toBe("glacier analytics");
    expect(nameKey("Foliowise: Portfolio Tracker")).toBe("foliowise");
    expect(nameKey("Café Ünited")).toBe("cafe united");
    expect(sameAppScore({ name: "Foliowise: Portfolio Tracker", developer: "Foliowise GmbH" }, { name: "Foliowise - Portfolio Tracker", developer: "Foliowise" })).toBe(1);
    expect(sameAppScore({ name: "Foliowise", developer: "Foliowise GmbH" }, { name: "Quillvane", developer: "Stack Labs" })).toBe(0);
    // Same name, other developer: not the same app.
    expect(sameAppScore({ name: "Portfolio", developer: "A Inc" }, { name: "Portfolio", developer: "B Ltd" })).toBe(0.7);
  });

  it("finds our own pair from the project, links others by hand and unlinks them", async () => {
    const { db } = await setup();
    expect(await pairOf(db, "s", { appStoreId: "111" })).toEqual({ appStoreId: "111", playPackage: "com.ours.app", own: true });
    expect(await pairOf(db, "s", { playPackage: "com.other" })).toBeNull();
    await linkPair(db, "s", "222", "com.other");
    expect(await pairOf(db, "s", { playPackage: "com.other" })).toEqual({ appStoreId: "222", playPackage: "com.other", own: false });
    // Linking one side again moves it: one partner per app.
    await linkPair(db, "s", "333", "com.other");
    expect(await pairOf(db, "s", { appStoreId: "222" })).toBeNull();
    await unlinkPair(db, "s", "333");
    expect(await pairOf(db, "s", { playPackage: "com.other" })).toBeNull();
  });

  it("suggests the other store's listing from names and developers we have seen", async () => {
    const { db, pg } = await setup();
    await pg.query(`INSERT INTO parallax.play_snapshot (country, package, observed_on, observed_at, name, developer) VALUES
      ('de', 'com.glacieranalytics', '2026-12-29', now(), 'Glacier Analytics – Dividends', 'Glacier Analytics'),
      ('de', 'com.other', '2026-12-29', now(), 'Dividend Glacier Game', 'Games Ltd')`);
    const play = await suggestPlay(db, { name: "Glacier Analytics", developer: "Glacier Analytics" });
    expect(play.map((s) => s.key)).toEqual(["com.glacieranalytics"]);
    await pg.query(`INSERT INTO parallax.app_snapshot (source, country, app_id, observed_on, observed_at, name, seller) VALUES
      ('apple-search-api', 'de', 1000000001, '2026-12-29', now(), 'Glacier Analytics', 'Glacier Analytics')`);
    const apple = await suggestAppStore(db, { name: "Glacier Analytics – Dividends", developer: "Glacier Analytics" });
    expect(apple.map((s) => s.key)).toEqual(["1000000001"]);
  });
});
