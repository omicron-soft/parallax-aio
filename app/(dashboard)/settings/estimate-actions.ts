"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { estimateFromForm } from "@/lib/estimate/form";
import { resetEstimateSettings, saveEstimateSettings } from "@/lib/estimate/settings";

export type EstimateState = { error: string | null; saved: boolean };

export async function saveEstimateAction(_prev: EstimateState, form: FormData): Promise<EstimateState> {
  const session = await auth();
  if (!session?.user?.id) return { error: "Sign in again.", saved: false };
  await saveEstimateSettings(db, estimateFromForm(form));
  revalidatePath("/settings");
  revalidatePath("/p", "layout");
  return { error: null, saved: true };
}

export async function resetEstimateAction(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) return;
  await resetEstimateSettings(db);
  revalidatePath("/settings");
  revalidatePath("/p", "layout");
}
