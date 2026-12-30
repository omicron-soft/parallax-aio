import type { PrismaClient } from "@prisma/client";
import { DEFAULT_ESTIMATE, normaliseEstimate, type EstimateSettings } from "./model";

type Db = Pick<PrismaClient, "$queryRawUnsafe" | "$executeRawUnsafe">;

const KEY = "install-estimate";

/** The install estimate model as the operator set it in Settings; the starting values until then. */
export async function getEstimateSettings(db: Db): Promise<EstimateSettings> {
  const [ready] = (await db.$queryRawUnsafe(`SELECT to_regclass('parallax.app_setting') IS NOT NULL AS ready`)) as { ready: boolean }[];
  if (!ready?.ready) return DEFAULT_ESTIMATE;
  const [row] = (await db.$queryRawUnsafe(`SELECT value FROM parallax.app_setting WHERE key = $1`, KEY)) as { value: unknown }[];
  return row ? normaliseEstimate(row.value) : DEFAULT_ESTIMATE;
}

export async function saveEstimateSettings(db: Db, settings: EstimateSettings): Promise<void> {
  await db.$executeRawUnsafe(
    `INSERT INTO parallax.app_setting (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`,
    KEY,
    JSON.stringify(normaliseEstimate(settings))
  );
}

/** Back to the starting values. */
export async function resetEstimateSettings(db: Db): Promise<void> {
  await db.$executeRawUnsafe(`DELETE FROM parallax.app_setting WHERE key = $1`, KEY);
}
