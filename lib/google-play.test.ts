import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { followPlayApp, parsePackage, playApps, playUpdates, unfollowPlayApp } from "./google-play";

const schema = readFileSync(join(__dirname, "../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) =>
  ({
    $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows,
    $executeRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).affectedRows ?? 0,
  }) as never;

describe("google play", { timeout: 30_000 }, () => {
  it("reads package names from links", () => {
    expect(parsePackage("https://play.google.com/store/apps/details?id=com.example.app&hl=de")).toBe("com.example.app");
    expect(parsePackage(" com.example.app ")).toBe("com.example.app");
    expect(parsePackage("example")).toBeNull();
  });

  it("lists followed apps with ratings gained, updates, and stops following", async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    const db = adapter(pg);
    await pg.query(`INSERT INTO parallax.play_app (subject, country, package, origin) VALUES ('p', 'de', 'com.our.app', 'own')`);
    await followPlayApp(db, "p", ["de", "pl"], "com.rival.app");
    const snap = `INSERT INTO parallax.play_snapshot (country, package, observed_on, observed_at, name, ratings, installs) VALUES ('de', $1, $2, now(), $3, $4, '1.000+')`;
    await pg.query(snap, ["com.rival.app", new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10), "Rival", 100]);
    await pg.query(snap, ["com.rival.app", new Date().toISOString().slice(0, 10), "Rival", 160]);
    await pg.query(`INSERT INTO parallax.play_update VALUES ('de', 'com.rival.app', now() - interval '2 days', '2.0', 'Charts', now())`);
    const apps = await playApps(db, "p", "de");
    expect(apps.map((a) => [a.package, a.origin])).toEqual([["com.our.app", "own"], ["com.rival.app", "manual"]]);
    expect(apps[1]).toMatchObject({ name: "Rival", ratings: 160, ratings30: 60, installs: "1.000+" });
    expect(apps[1].history).toHaveLength(2);
    expect((await playUpdates(db, "p", "de"))[0]).toMatchObject({ name: "Rival", version: "2.0", notes: "Charts" });
    await unfollowPlayApp(db, "p", "de", "com.rival.app");
    await unfollowPlayApp(db, "p", "de", "com.our.app");
    expect((await playApps(db, "p", "de")).map((a) => a.package)).toEqual(["com.our.app"]);
  });
});
