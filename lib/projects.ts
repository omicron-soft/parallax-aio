import type { PrismaClient } from "@prisma/client";

/**
 * Projects: what Parallax follows, each with its channels (web, mobile), stores,
 * countries and sites. Stored in parallax.subject, which the collectors read.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe">;

export type Project = {
  id: string;
  name: string;
  countries: string[];
  web: boolean;
  mobile: boolean;
  appStore: boolean;
  googlePlay: boolean;
  /** Our own app in the App Store, if it is there. */
  appStoreId: string | null;
  /** Our own app in Google Play: its package name. */
  playPackage: string | null;
  /** Ids of the sites (table "Site") that belong to the project. */
  siteIds: string[];
  autoCompetitors: number;
  createdAt: Date;
  queries: number;
  lastObservedAt: Date | null;
};

export type ProjectSettings = Omit<Project, "id" | "createdAt" | "queries" | "lastObservedAt">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

export async function projectsReady(db: Db): Promise<boolean> {
  const [r] = await rows(
    db,
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'parallax' AND table_name = 'subject' AND column_name = 'site_ids') AS ready`
  );
  return Boolean(r?.ready);
}

const SELECT = `SELECT p.id, p.name, p.countries, p.web, p.mobile, p.app_store, p.google_play, p.app_store_id::text AS app_store_id,
    p.play_package, p.site_ids, p.auto_competitors, p.created_at,
    (SELECT count(*) FROM parallax.tracked_query q WHERE q.subject = p.id AND q.active)::int AS queries,
    (SELECT max(observed_at) FROM parallax.store_search s WHERE s.subject = p.id AND s.status = 'ok') AS last_observed_at
  FROM parallax.subject p`;

function toProject(r: Record<string, unknown>): Project {
  return {
    id: String(r.id),
    name: String(r.name),
    countries: (r.countries as string[]) ?? [],
    web: Boolean(r.web),
    mobile: Boolean(r.mobile),
    appStore: Boolean(r.app_store),
    googlePlay: Boolean(r.google_play),
    appStoreId: (r.app_store_id as string | null) ?? null,
    playPackage: (r.play_package as string | null) ?? null,
    siteIds: (r.site_ids as string[]) ?? [],
    autoCompetitors: Number(r.auto_competitors ?? 10),
    createdAt: r.created_at as Date,
    queries: Number(r.queries ?? 0),
    lastObservedAt: (r.last_observed_at as Date | null) ?? null,
  };
}

export async function listProjects(db: Db): Promise<Project[]> {
  if (!(await projectsReady(db))) return [];
  return (await rows(db, `${SELECT} ORDER BY p.name`)).map(toProject);
}

export async function getProject(db: Db, id: string): Promise<Project | null> {
  if (!(await projectsReady(db))) return null;
  const [r] = await rows(db, `${SELECT} WHERE p.id = $1`, id);
  return r ? toProject(r) : null;
}

/** "My App!" → "my-app". */
export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Two-letter store country codes, lower case, known to Intl, without repeats. */
export function cleanCountries(input: string[]): string[] {
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  const out: string[] = [];
  for (const raw of input) {
    const code = raw.trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(code) || out.includes(code)) continue;
    try {
      // Intl names a known region; an unknown code comes back as itself or as "Unknown Region" (ZZ).
      const name = regions.of(code.toUpperCase());
      if (name && name !== code.toUpperCase() && !/unknown/i.test(name)) out.push(code);
    } catch {
      // not a region
    }
  }
  return out;
}

export function validate(s: ProjectSettings): string | null {
  if (!s.name.trim()) return "Give the project a name.";
  if (!s.web && !s.mobile) return "Tick Web, Mobile or both.";
  if (s.mobile && !s.appStore && !s.googlePlay) return "A mobile project needs at least one store.";
  if (s.mobile && !s.countries.length) return "Choose at least one country for the stores.";
  if (s.appStoreId && !/^\d{6,12}$/.test(s.appStoreId)) return "The App Store ID is the number in the app's store link (…/id123456789).";
  if (s.playPackage && !/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(s.playPackage)) return "The Google Play package looks like com.example.app.";
  if (s.autoCompetitors < 0 || s.autoCompetitors > 50) return "Follow between 0 and 50 competitors automatically.";
  return null;
}

export async function createProject(db: Db, s: ProjectSettings): Promise<string> {
  const base = slugify(s.name) || "project";
  let id = base;
  for (let n = 2; (await rows(db, "SELECT 1 FROM parallax.subject WHERE id = $1", id)).length; n++) id = `${base}-${n}`;
  await db.$executeRawUnsafe(
    `INSERT INTO parallax.subject (id, name, countries, web, mobile, app_store, google_play, app_store_id, play_package, site_ids, auto_competitors)
     VALUES ($1, $2, $3::text[], $4, $5, $6, $7, $8::bigint, $9, $10::text[], $11)`,
    id, s.name.trim(), s.countries, s.web, s.mobile, s.appStore, s.googlePlay, s.appStoreId, s.playPackage, s.siteIds, s.autoCompetitors
  );
  await syncOwnApp(db, id, s.appStoreId);
  return id;
}

export async function updateProject(db: Db, id: string, s: ProjectSettings): Promise<void> {
  await db.$executeRawUnsafe(
    `UPDATE parallax.subject SET name = $2, countries = $3::text[], web = $4, mobile = $5, app_store = $6, google_play = $7,
       app_store_id = $8::bigint, play_package = $9, site_ids = $10::text[], auto_competitors = $11, updated_at = now()
     WHERE id = $1`,
    id, s.name.trim(), s.countries, s.web, s.mobile, s.appStore, s.googlePlay, s.appStoreId, s.playPackage, s.siteIds, s.autoCompetitors
  );
  await syncOwnApp(db, id, s.appStoreId);
}

/** The positions screens read our app from parallax.own_app; keep it in step at once instead of at the next collection. */
async function syncOwnApp(db: Db, id: string, appStoreId: string | null): Promise<void> {
  if (appStoreId) {
    await db.$executeRawUnsafe(
      `INSERT INTO parallax.own_app VALUES ($1, 'apple-search-api', $2::bigint)
       ON CONFLICT (subject, source) DO UPDATE SET app_id = excluded.app_id`, id, appStoreId);
  } else {
    await db.$executeRawUnsafe(`DELETE FROM parallax.own_app WHERE subject = $1 AND source = 'apple-search-api'`, id);
  }
}
