import type { PrismaClient } from "@prisma/client";
import { calibrate, type Calibration } from "@/lib/estimate/calibrate";
import type { EstimateSettings } from "@/lib/estimate/model";
import { trafficTotals } from "@/lib/estimate/serp";
import { periods } from "./funnel";
import { consoleRows, lastConsoleDay } from "./queries";

type Db = Pick<PrismaClient, "$queryRawUnsafe">;

/**
 * Console vs model for our App Store app in one country: search downloads over the last 28 days
 * with figures against the model's installs a day at today's positions. Null before the first figures.
 */
export async function appStoreCalibration(db: Db, subject: string, appId: string, country: string, settings: EstimateSettings): Promise<Calibration | null> {
  const lastDay = await lastConsoleDay(db, "app-store", appId);
  if (!lastDay) return null;
  const span = periods(lastDay).current;
  const rows = await consoleRows(db, "app-store", appId, ...span);
  const days = new Set(rows.map((r) => r.day)).size;
  const searchDownloads = rows.filter((r) => r.country === country && r.source === "search" && r.metric === "downloads").reduce((s, r) => s + r.value, 0);
  const traffic = (await trafficTotals(db, subject, country, "app-store", settings)).get(appId) ?? null;
  return calibrate({ country, searchDownloads, days, estimatedInstallsPerDay: traffic?.installs ?? null, settings });
}
