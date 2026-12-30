import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { cleanCountries, createProject, getProject, listProjects, slugify, updateProject, validate, type ProjectSettings } from "./projects";

const schema = readFileSync(join(__dirname, "../collectors/app-store/src/schema.sql"), "utf8");
const adapter = (pg: PGlite) =>
  ({
    $queryRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).rows,
    $executeRawUnsafe: async (sql: string, ...p: unknown[]) => (await pg.query(sql, p)).affectedRows ?? 0,
  }) as never;

const settings = (over: Partial<ProjectSettings> = {}): ProjectSettings => ({
  name: "My App",
  countries: ["de", "pl"],
  web: false,
  mobile: true,
  appStore: true,
  googlePlay: false,
  appStoreId: null,
  playPackage: null,
  siteIds: [],
  autoCompetitors: 10,
  ...over,
});

describe("projects", { timeout: 30_000 }, () => {
  it("turns names into URL ids and keeps only real country codes", () => {
    expect(slugify("Über App! 2")).toBe("uber-app-2");
    expect(cleanCountries(["DE", "pl", "de", "xx", "zz", "usa", "gb"])).toEqual(["de", "pl", "gb"]);
  });

  it("refuses settings that cannot work", () => {
    expect(validate(settings())).toBeNull();
    expect(validate(settings({ web: false, mobile: false }))).toMatch(/Web, Mobile/);
    expect(validate(settings({ appStore: false, googlePlay: false }))).toMatch(/store/);
    expect(validate(settings({ countries: [] }))).toMatch(/country/);
    expect(validate(settings({ appStoreId: "abc" }))).toMatch(/App Store ID/);
    expect(validate(settings({ googlePlay: true, playPackage: "not a package" }))).toMatch(/package/);
    expect(validate(settings({ mobile: false, web: true, countries: [] }))).toBeNull();
  });

  it("creates projects with unique ids and saves their settings", async () => {
    const pg = new PGlite();
    await pg.exec(schema);
    const db = adapter(pg);
    const a = await createProject(db, settings());
    const b = await createProject(db, settings({ appStoreId: "1000000002" }));
    expect([a, b]).toEqual(["my-app", "my-app-2"]);
    expect((await pg.query("SELECT subject, app_id::text FROM parallax.own_app")).rows).toEqual([{ subject: "my-app-2", app_id: "1000000002" }]);
    await updateProject(db, a, settings({ name: "Renamed", web: true, siteIds: ["s1"], googlePlay: true, playPackage: "com.example.app" }));
    expect(await getProject(db, a)).toMatchObject({ name: "Renamed", web: true, siteIds: ["s1"], googlePlay: true, playPackage: "com.example.app" });
    expect((await listProjects(db)).map((p) => p.name)).toEqual(["My App", "Renamed"]);
  });
});
