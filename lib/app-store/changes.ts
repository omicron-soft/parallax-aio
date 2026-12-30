import type { PrismaClient } from "@prisma/client";
import { SOURCE } from "./queries";

/**
 * "What changed?" for a project: new versions in both stores, listing and
 * screenshot changes, apps that entered or left a top 10, all in one feed.
 */

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

async function rows(db: Db, sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]> {
  return (await db.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
}

export type Change = {
  kind: "version" | "play-update" | "listing" | "screenshots" | "entered" | "left";
  at: Date;
  country: string;
  app: string;
  appId: string | null;
  iconUrl: string | null;
  /** The version, the query of a top-10 move, or what changed in a listing. */
  title: string;
  detail: string | null;
};

const exists = async (db: Db, table: string) => Boolean((await rows(db, `SELECT to_regclass($1) IS NOT NULL AS ok`, table))[0]?.ok);

export async function changeFeed(db: Db, subject: string, { days = 14, limit = 80 }: { days?: number; limit?: number } = {}): Promise<Change[]> {
  const out: Change[] = [];
  const icon = `(SELECT icon_url FROM parallax.app_snapshot s WHERE s.source = '${SOURCE}' AND s.country = x.country AND s.app_id = x.app_id ORDER BY observed_on DESC LIMIT 1)`;
  if (await exists(db, "parallax.app_version")) {
    for (const r of await rows(
      db,
      `SELECT x.country, x.app_id::text AS app_id, x.version, x.released_at AS at, x.release_notes,
         (SELECT name FROM parallax.app_snapshot s WHERE s.source = x.source AND s.country = x.country AND s.app_id = x.app_id ORDER BY observed_on DESC LIMIT 1) AS name, ${icon} AS icon
       FROM parallax.app_version x JOIN parallax.watched_app w ON w.subject = $1 AND w.source = x.source AND w.country = x.country AND w.app_id = x.app_id AND w.active
       WHERE x.released_at > now() - make_interval(days => $2::int)`,
      subject,
      days
    )) {
      out.push({ kind: "version", at: r.at as Date, country: String(r.country), app: String(r.name ?? r.app_id), appId: String(r.app_id), iconUrl: (r.icon as string) ?? null, title: String(r.version), detail: (r.release_notes as string) ?? null });
    }
    for (const r of await rows(
      db,
      `SELECT x.country, x.app_id::text AS app_id, x.observed_at AS at, x.name, ${icon} AS icon,
         jsonb_array_length(x.screenshots) AS after, jsonb_array_length(x.prev) AS before
       FROM (SELECT s.*, lag(s.screenshots) OVER (PARTITION BY s.country, s.app_id ORDER BY s.observed_on) AS prev FROM parallax.app_snapshot s) x
       JOIN parallax.watched_app w ON w.subject = $1 AND w.source = x.source AND w.country = x.country AND w.app_id = x.app_id AND w.active
       WHERE x.prev IS NOT NULL AND x.screenshots IS DISTINCT FROM x.prev AND x.observed_at > now() - make_interval(days => $2::int)`,
      subject,
      days
    )) {
      out.push({ kind: "screenshots", at: r.at as Date, country: String(r.country), app: String(r.name), appId: String(r.app_id), iconUrl: (r.icon as string) ?? null, title: "New screenshots", detail: `${r.before} → ${r.after}` });
    }
    for (const r of await rows(
      db,
      `SELECT x.country, x.app_id::text AS app_id, x.first_seen AS at, x.name, x.old_name, x.price, x.old_price,
         x.description IS DISTINCT FROM x.old_description AS described, ${icon} AS icon
       FROM parallax.listing_change x
       WHERE x.source = $3 AND x.first_seen > now() - make_interval(days => $2::int)
         AND (x.country, x.app_id) IN (SELECT country, app_id FROM parallax.watched_app WHERE subject = $1 AND active)`,
      subject,
      days,
      SOURCE
    )) {
      const parts: string[] = [];
      if (r.name !== r.old_name) parts.push(`name: ${r.old_name} → ${r.name}`);
      if (r.price !== r.old_price) parts.push(`price: ${r.old_price ?? "–"} → ${r.price ?? "–"}`);
      if (r.described) parts.push("description rewritten");
      if (parts.length) out.push({ kind: "listing", at: r.at as Date, country: String(r.country), app: String(r.name), appId: String(r.app_id), iconUrl: (r.icon as string) ?? null, title: "Listing changed", detail: parts.join(" · ") });
    }
  }
  // Top-10 moves between the two latest readings of each query.
  for (const r of await rows(
    db,
    `WITH cur AS (SELECT * FROM parallax.search_age WHERE subject = $1 AND source = $3 AND age = 1 AND observed_at > now() - make_interval(days => $2::int)
                    AND term IN (SELECT term FROM parallax.tracked_query WHERE subject = $1 AND active)),
          prev AS (SELECT * FROM parallax.search_age WHERE subject = $1 AND source = $3 AND age = 2)
     SELECT 'entered' AS kind, c.country, c.term, c.observed_at AS at, p.app_id::text AS app_id, p.name, p.position
     FROM cur c JOIN prev v ON v.country = c.country AND v.term = c.term
     JOIN parallax.store_position p ON p.search_id = c.id AND p.position <= 10
     WHERE p.app_id NOT IN (SELECT app_id FROM parallax.store_position WHERE search_id = v.id AND position <= 10)
     UNION ALL
     SELECT 'left', c.country, c.term, c.observed_at, p.app_id::text, p.name, p.position
     FROM cur c JOIN prev v ON v.country = c.country AND v.term = c.term
     JOIN parallax.store_position p ON p.search_id = v.id AND p.position <= 10
     WHERE p.app_id NOT IN (SELECT app_id FROM parallax.store_position WHERE search_id = c.id AND position <= 10)`,
    subject,
    days,
    SOURCE
  )) {
    out.push({
      kind: r.kind === "entered" ? "entered" : "left",
      at: r.at as Date,
      country: String(r.country),
      app: String(r.name),
      appId: String(r.app_id),
      iconUrl: null,
      title: String(r.term),
      detail: r.kind === "entered" ? `now #${r.position}` : `was #${r.position}`,
    });
  }
  if (await exists(db, "parallax.play_update")) {
    for (const r of await rows(
      db,
      `SELECT u.country, u.package, u.updated_at AS at, u.version, u.recent_changes,
         (SELECT name FROM parallax.play_snapshot s WHERE s.country = u.country AND s.package = u.package ORDER BY observed_on DESC LIMIT 1) AS name,
         (SELECT icon_url FROM parallax.play_snapshot s WHERE s.country = u.country AND s.package = u.package ORDER BY observed_on DESC LIMIT 1) AS icon
       FROM parallax.play_update u JOIN parallax.play_app w ON w.subject = $1 AND w.country = u.country AND w.package = u.package AND w.active
       WHERE u.updated_at > now() - make_interval(days => $2::int)`,
      subject,
      days
    )) {
      out.push({ kind: "play-update", at: r.at as Date, country: String(r.country), app: String(r.name ?? r.package), appId: null, iconUrl: (r.icon as string) ?? null, title: String(r.version ?? "Update"), detail: (r.recent_changes as string) ?? null });
    }
  }
  // One store update usually shows in every country: keep the first country per app and version.
  const seen = new Set<string>();
  return out
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .filter((c) => {
      if (c.kind !== "version" && c.kind !== "play-update") return true;
      const key = `${c.kind}:${c.app}:${c.title}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

export type Pulse = { reviews7: number; reviewsPrev7: number; rating7: number | null; ratingPrev7: number | null; reviewsDaily: number[] };

/** Reviews of followed App Store apps in the last 7 days against the 7 before, and per day for 30 days. */
export async function reviewPulse(db: Db, subject: string): Promise<Pulse | null> {
  if (!(await exists(db, "parallax.app_review"))) return null;
  const [r] = await rows(
    db,
    `WITH r AS (SELECT r.* FROM parallax.app_review r JOIN parallax.watched_app w ON w.subject = $1 AND w.source = r.source AND w.country = r.country AND w.app_id = r.app_id AND w.active
                WHERE r.published_at > now() - interval '30 days')
     SELECT count(*) FILTER (WHERE published_at > now() - interval '7 days')::int AS n7,
            count(*) FILTER (WHERE published_at <= now() - interval '7 days' AND published_at > now() - interval '14 days')::int AS p7,
            avg(rating) FILTER (WHERE published_at > now() - interval '7 days') AS a7,
            avg(rating) FILTER (WHERE published_at <= now() - interval '7 days' AND published_at > now() - interval '14 days') AS ap7,
            (SELECT array_agg(coalesce(n, 0) ORDER BY d) FROM generate_series(current_date - 29, current_date, '1 day') d
               LEFT JOIN (SELECT published_at::date AS day, count(*) AS n FROM r GROUP BY 1) c ON c.day = d) AS daily
     FROM r`,
    subject
  );
  return {
    reviews7: Number(r?.n7 ?? 0),
    reviewsPrev7: Number(r?.p7 ?? 0),
    rating7: r?.a7 === null || r?.a7 === undefined ? null : Number(r.a7),
    ratingPrev7: r?.ap7 === null || r?.ap7 === undefined ? null : Number(r.ap7),
    reviewsDaily: ((r?.daily as number[]) ?? []).map(Number),
  };
}
