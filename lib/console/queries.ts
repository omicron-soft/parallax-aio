import type { PrismaClient } from "@prisma/client";
import type { ConsoleRow, ConsoleStore } from "./funnel";

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

async function ready(db: Db): Promise<boolean> {
  const [r] = (await db.$queryRawUnsafe(`SELECT to_regclass('parallax.console_metric') IS NOT NULL AS ready`)) as { ready: boolean }[];
  return r?.ready === true;
}

/** The newest day with console figures for the app, or null before the first. */
export async function lastConsoleDay(db: Db, store: ConsoleStore, app: string): Promise<string | null> {
  if (!(await ready(db))) return null;
  const [r] = (await db.$queryRawUnsafe(`SELECT max(day)::text AS day FROM parallax.console_metric WHERE store = $1 AND app = $2`, store, app)) as { day: string | null }[];
  return r?.day ?? null;
}

/** Daily figures of the app between two days, both included. */
export async function consoleRows(db: Db, store: ConsoleStore, app: string, from: string, to: string): Promise<ConsoleRow[]> {
  if (!(await ready(db))) return [];
  const rows = (await db.$queryRawUnsafe(
    `SELECT day::text AS day, country, source, metric, value::float8 AS value FROM parallax.console_metric
     WHERE store = $1 AND app = $2 AND day BETWEEN $3::date AND $4::date`,
    store, app, from, to
  )) as ConsoleRow[];
  return rows.map((r) => ({ ...r, value: Number(r.value) }));
}

export type ConsoleReview = { id: string; rating: number; title: string | null; body: string | null; country: string | null; language: string | null; version: string | null; publishedAt: Date };

/** The newest console reviews of the app. */
export async function consoleReviews(db: Db, store: ConsoleStore, app: string, limit = 10): Promise<ConsoleReview[]> {
  const [r] = (await db.$queryRawUnsafe(`SELECT to_regclass('parallax.console_review') IS NOT NULL AS ready`)) as { ready: boolean }[];
  if (!r?.ready) return [];
  const rows = (await db.$queryRawUnsafe(
    `SELECT review_id, rating, title, body, country, language, version, published_at FROM parallax.console_review
     WHERE store = $1 AND app = $2 ORDER BY published_at DESC LIMIT $3`,
    store, app, limit
  )) as Record<string, unknown>[];
  return rows.map((x) => ({
    id: String(x.review_id), rating: Number(x.rating), title: (x.title as string) ?? null, body: (x.body as string) ?? null,
    country: (x.country as string) ?? null, language: (x.language as string) ?? null, version: (x.version as string) ?? null, publishedAt: x.published_at as Date,
  }));
}
