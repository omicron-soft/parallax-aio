import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import {
  collectionStatus,
  collectorReady,
  competitorsFor,
  historyFor,
  listSubjects,
  listingChangesFor,
  queriesFor,
  topFor,
} from "./queries";

// The collector's own schema, so the queries are checked against what it writes.
const schema = readFileSync(join(__dirname, "../../collectors/app-store/src/schema.sql"), "utf8");

function adapter(pg: PGlite) {
  return { $queryRawUnsafe: async (sql: string, ...params: unknown[]) => (await pg.query(sql, params)).rows } as never;
}

async function reading(pg: PGlite, day: string, term: string, apps: [number, string][], status = "ok") {
  const { rows } = await pg.query<{ id: number }>(
    `INSERT INTO parallax.store_search (subject, source, country, term, observed_on, observed_at, status, result_count)
     VALUES ('ledgerly', 'apple-search-api', 'de', $1, $2, $3, $4, $5) RETURNING id`,
    [term, day, `${day}T07:20:00Z`, status, status === "ok" ? apps.length : null]
  );
  for (const [index, [id, name]] of apps.entries()) {
    await pg.query("INSERT INTO parallax.store_position VALUES ($1, $2, $3, $4, 4.5, 10)", [rows[0].id, index + 1, id, name]);
  }
}

async function setup() {
  const pg = new PGlite();
  expect(await collectorReady(adapter(pg))).toBe(false);
  await pg.exec(schema);
  await pg.query(`INSERT INTO parallax.subject VALUES ('ledgerly', 'Example', '{de}', now())`);
  await pg.query(`INSERT INTO parallax.tracked_query (subject, term) VALUES ('ledgerly', 'portfolio tracker'), ('ledgerly', 'dividenden')`);
  await reading(pg, "2026-12-21", "portfolio tracker", [[1, "Foliowise"], [2, "Quillvane"], [3, "Tickerly"]]);
  await reading(pg, "2026-12-28", "portfolio tracker", [[4, "Newcomer"], [1, "Foliowise"], [3, "Tickerly"], [9, "Ledgerly"]]);
  await reading(pg, "2026-12-28", "dividenden", [[2, "Quillvane"]]);
  await pg.query("INSERT INTO parallax.own_app VALUES ('ledgerly', 'apple-search-api', 9)");
  return adapter(pg);
}

// PGlite starts slowly when several test files run at once.
describe("App Store queries", { timeout: 30_000 }, () => {
  it("summarises the subject and its last collection", async () => {
    const db = await setup();
    expect(await collectorReady(db)).toBe(true);
    const [subject] = await listSubjects(db);
    expect(subject).toMatchObject({ subject: "ledgerly", name: "Example", countries: ["de"], queries: 2, ownAppId: "9" });
    expect(await collectionStatus(db, "ledgerly")).toMatchObject({ day: "2026-12-28", ok: 2, total: 2 });
  });

  it("gives each query its own position, leaders and newcomers", async () => {
    const rows = await queriesFor(await setup(), "ledgerly", "de");
    expect(rows).toEqual([
      expect.objectContaining({ term: "dividenden", ownPosition: null, newInTop10: null }),
      expect.objectContaining({ term: "portfolio tracker", ownPosition: 4 }),
    ]);
    const names = (apps: { name: string }[] | null) => apps?.map((a) => a.name) ?? null;
    expect(rows.map((r) => [names(r.leaders), names(r.newInTop10)])).toEqual([
      [["Quillvane"], null],
      [["Newcomer", "Foliowise", "Tickerly", "Ledgerly"], ["Newcomer", "Ledgerly"]],
    ]);
    // Every app comes with its store ID, so a table can link to its page.
    expect(rows[1].leaders.every((a) => /^\d+$/.test(a.appId))).toBe(true);
    expect(rows[1].newInTop10?.every((a) => /^\d+$/.test(a.appId))).toBe(true);
  });

  it("marks changes in the top 10 and our app", async () => {
    const top = await topFor(await setup(), "ledgerly", "de", "portfolio tracker");
    expect(top.map((a) => [a.name, a.change, a.own])).toEqual([
      ["Newcomer", "new", false],
      ["Foliowise", -1, false],
      ["Tickerly", 0, false],
      ["Ledgerly", "new", true],
    ]);
  });

  it("ranks competitors without our app and draws history with gaps", async () => {
    const db = await setup();
    const competitors = await competitorsFor(db, "ledgerly", "de");
    expect(competitors.map((c) => c.name)).not.toContain("Ledgerly");
    expect(competitors[0]).toMatchObject({ name: "Quillvane", inTop10: 1 });
    const history = await historyFor(db, "ledgerly", "de", "portfolio tracker");
    expect(history.days).toEqual(["2026-12-21", "2026-12-28"]);
    const newcomer = history.series.find((s) => s.name === "Newcomer")!;
    expect(newcomer.points).toEqual([{ day: "2026-12-28", position: 1 }]);
    expect(history.series.find((s) => s.name === "Ledgerly")?.own).toBe(true);
  });

  it("lists listing changes with what changed", async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    const insert = `INSERT INTO parallax.store_listing (source, country, app_id, first_seen, content_hash, name, price, version, description, url)
                    VALUES ('apple-search-api', 'de', 1, now() - $1::interval, $2, $3, 'Free', $4, $5, 'https://apps.apple.com/x')`;
    await pg.query(insert, ["10 days", "a", "Foliowise", "1.0", "old"]);
    await pg.query(insert, ["1 day", "b", "Foliowise Pro", "1.1", "new"]);
    const [change] = await listingChangesFor(adapter(pg), "de");
    expect(change.changes).toEqual(["Name: Foliowise → Foliowise Pro", "Version 1.1", "Description"]);
  });
});
