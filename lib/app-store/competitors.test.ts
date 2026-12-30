import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { appDetail, competitorsReady, monthlyReviews, parseAppId, recentUpdates, releases, unwatchApp, watchApp, watchList } from "./competitors";

const schema = readFileSync(join(__dirname, "../../collectors/app-store/src/schema.sql"), "utf8");

function adapter(pg: PGlite) {
  return {
    $queryRawUnsafe: async (sql: string, ...params: unknown[]) => (await pg.query(sql, params)).rows,
    $executeRawUnsafe: async (sql: string, ...params: unknown[]) => (await pg.query(sql, params)).affectedRows ?? 0,
  } as never;
}

async function setup() {
  const pg = new PGlite();
  await pg.exec(schema);
  const q = (sql: string, params: unknown[] = []) => pg.query(sql, params);
  await q(`INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES
           ('ledgerly', 'apple-search-api', 'de', 1, 'auto'), ('ledgerly', 'apple-search-api', 'de', 2, 'manual')`);
  const snap = `INSERT INTO parallax.app_snapshot (source, country, app_id, observed_on, observed_at, name, version, version_date, rating, rating_count, screenshots)
                VALUES ('apple-search-api', 'de', $1, $2, $2::date + time '07:00', $3, $4, now() - interval '3 days', 4.5, $5, $6)`;
  await q(snap, [1, "2026-11-20", "Foliowise", "1.0", 100, '["a","b"]']);
  await q(snap, [1, new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), "Foliowise", "1.1", 140, '["a","b","c"]']);
  await q(snap, [2, new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), "Quillvane", "2.0", 50, "[]"]);
  await q(`INSERT INTO parallax.app_version VALUES ('apple-search-api', 'de', 1, '1.1', now() - interval '3 days', 'Dividends calendar', now()),
                                                   ('apple-search-api', 'de', 1, '1.0', now() - interval '90 days', 'First', now() - interval '90 days')`);
  const review = `INSERT INTO parallax.app_review VALUES ('apple-search-api', 'de', 1, $1, $2, 't', 'b', '1.1', 'h', now() - $3::interval, now())`;
  await q(review, ["r1", 5, "1 day"]);
  await q(review, ["r2", 2, "2 days"]);
  await q(review, ["r3", 4, "60 days"]);
  return { db: adapter(pg), pg };
}

describe("competitors", { timeout: 30_000 }, () => {
  it("lists followed apps with ratings gained and recent reviews", async () => {
    const { db } = await setup();
    expect(await competitorsReady(db)).toBe(true);
    const list = await watchList(db, "ledgerly", "de");
    expect(list.map((a) => a.name)).toEqual(["Foliowise", "Quillvane"]);
    expect(list[0]).toMatchObject({ ratingCount: 140, ratings30: 40, ratings7: 40, reviews30: 2, reviewRating30: 3.5, version: "1.1" });
    expect(list[1]).toMatchObject({ ratings30: null, reviews30: 0 });
  });

  it("shows versions released lately with their notes", async () => {
    const { db } = await setup();
    const updates = await recentUpdates(db, "ledgerly", "de");
    expect(updates).toEqual([expect.objectContaining({ name: "Foliowise", version: "1.1", notes: "Dividends calendar" })]);
  });

  it("builds an app's history and filters reviews by stars", async () => {
    const { db } = await setup();
    const detail = await appDetail(db, "ledgerly", "de", "1");
    expect(detail.snapshot).toMatchObject({ name: "Foliowise", ratingCount: 140, screenshots: ["a", "b", "c"] });
    // The screenshots changed yesterday, after version 1.1 came out three days ago.
    expect(detail.timeline.map((t) => t.kind)).toEqual(["screenshots", "version", "version"]);
    expect(detail.reviewStats).toMatchObject({ total: 3, byRating: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 } });
    const twos = await appDetail(db, "ledgerly", "de", "1", { stars: 2 });
    expect(twos.reviews.map((r) => r.id)).toEqual(["r2"]);
  });

  it("adds apps by link, and a stopped app becomes a manual entry", async () => {
    const { db, pg } = await setup();
    expect(parseAppId("https://apps.apple.com/de/app/Quillvane/id1000000002?l=en")).toBe("1000000002");
    expect(parseAppId(" 1000000002 ")).toBe("1000000002");
    expect(parseAppId("Quillvane")).toBeNull();
    await watchApp(db, "ledgerly", ["de", "pl"], "1000000002");
    await unwatchApp(db, "ledgerly", "de", "1");
    const { rows } = await pg.query<{ app_id: string; country: string; origin: string; active: boolean }>(
      "SELECT w.app_id::text AS app_id, country, origin, active FROM parallax.watched_app w ORDER BY w.app_id, country");
    expect(rows).toEqual([
      { app_id: "1", country: "de", origin: "manual", active: false },
      { app_id: "2", country: "de", origin: "manual", active: true },
      { app_id: "1000000002", country: "de", origin: "manual", active: true },
      { app_id: "1000000002", country: "pl", origin: "manual", active: true },
    ]);
  });
});

describe("charts data", { timeout: 30_000 }, () => {
  it("counts reviews per month and star, and marks months older than a full feed as unknown", async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    await pg.query(`INSERT INTO parallax.watched_app (subject, source, country, app_id, origin) VALUES ('s', 'apple-search-api', 'de', 1, 'auto'), ('s', 'apple-search-api', 'de', 2, 'auto')`);
    // App 1: 500 reviews, all in the last 3 months, so older months are unknown. App 2: 2 reviews, a year apart.
    await pg.query(`INSERT INTO parallax.app_review SELECT 'apple-search-api', 'de', 1, 'a' || g, 1 + g % 5, null, null, '1.' || (g % 3), null,
                    now() - (g % 80) * interval '1 day', now() FROM generate_series(1, 500) g`);
    await pg.query(`INSERT INTO parallax.app_review VALUES ('apple-search-api', 'de', 2, 'b1', 5, null, null, '2.0', null, now(), now()),
                    ('apple-search-api', 'de', 2, 'b2', 1, null, null, '1.0', null, now() - interval '12 months', now())`);
    const data = await monthlyReviews(adapter(pg), "s", "de");
    expect(data.months).toHaveLength(24);
    const one = data.apps.find((a) => a.appId === "1")!;
    const two = data.apps.find((a) => a.appId === "2")!;
    expect(one.total.slice(0, 10).every((v) => v === null)).toBe(true);
    expect(one.total.reduce<number>((a, v) => a + (v ?? 0), 0)).toBeLessThanOrEqual(500);
    expect(two.total.filter((v) => v !== null)).toHaveLength(24);
    expect(two.total.at(-1)).toBe(1);
    expect(two.stars[5].at(-1)).toBe(1);
    expect(two.average.at(-1)).toBe(5);
    const shipped = await releases(adapter(pg), "de", "2", data.months[0] + "-01");
    expect(shipped.map((r) => r.version)).toEqual(["1.0", "2.0"]);
  });
});
