"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { subjectInfo } from "@/lib/app-store/queries";
import { appStoreCalibration } from "@/lib/console/calibration";
import { applyCalibration } from "@/lib/estimate/calibrate";
import { getEstimateSettings, saveEstimateSettings } from "@/lib/estimate/settings";

/** Sets a country's search volume to the suggestion, worked out again here from the stored figures. */
export async function applyCalibrationAction(form: FormData): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) return;
  const subject = String(form.get("subject") ?? "");
  const country = String(form.get("country") ?? "");
  const info = await subjectInfo(db, subject);
  if (!info?.ownAppId || !info.countries.includes(country)) return;
  const settings = await getEstimateSettings(db);
  const c = await appStoreCalibration(db, subject, info.ownAppId, country, settings);
  if (!c?.suggested) return;
  await saveEstimateSettings(db, applyCalibration(settings, country, c.suggested));
  revalidatePath("/settings");
  revalidatePath("/p", "layout");
}
