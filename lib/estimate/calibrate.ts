/**
 * Calibrating the install estimate with our own app's console figures (App Store only for now).
 *
 * The console counts first-time downloads that came from App Store search, per country and day;
 * the model estimates our app's installs a day from the queries we follow, at their positions.
 * Their ratio says how far the model's search volume for that country is off. The suggestion
 * scales the country's "searches a day at popularity 100" by it, keeping every share as it is.
 *
 * It leans high: people also find us by queries we do not follow, which the console counts and the
 * model does not. The operator applies a suggestion by hand; nothing changes on its own.
 */
import { DEFAULT_ESTIMATE, type EstimateSettings } from "./model";

/** Too few downloads say little: below this, over the period, there is no suggestion. */
export const MIN_DOWNLOADS = 30;

export type Calibration = {
  country: string;
  /** First-time downloads a day from App Store search, as the console counts them. */
  realPerDay: number;
  /** Installs a day the model gives our app over the queries we follow. */
  estimatedPerDay: number;
  /** Console ÷ model, or null without a model figure. */
  ratio: number | null;
  /** The country's App Store searches a day at popularity 100, now and suggested. */
  current: number;
  suggested: number | null;
  /** Why there is no suggestion, when there is none. */
  reason: string | null;
};

/** The volume row the model uses for a country: its own, else the "*" row. */
export function volumeFor(settings: EstimateSettings, country: string) {
  return settings.countries.find((c) => c.country === country) ?? settings.countries.find((c) => c.country === "*") ?? DEFAULT_ESTIMATE.countries[0];
}

export function calibrate(input: {
  country: string;
  searchDownloads: number;
  days: number;
  estimatedInstallsPerDay: number | null;
  settings: EstimateSettings;
}): Calibration {
  const { country, searchDownloads, days, settings } = input;
  const current = volumeFor(settings, country).searchesAt100;
  const realPerDay = days > 0 ? searchDownloads / days : 0;
  const estimatedPerDay = input.estimatedInstallsPerDay ?? 0;
  const ratio = estimatedPerDay > 0 ? realPerDay / estimatedPerDay : null;
  const base = { country, realPerDay, estimatedPerDay, ratio, current };
  if (ratio === null) return { ...base, suggested: null, reason: "The model gives our app no installs here: no position or no popularity for our queries yet." };
  if (searchDownloads < MIN_DOWNLOADS) return { ...base, suggested: null, reason: `Fewer than ${MIN_DOWNLOADS} downloads from search in these days: too few to go by.` };
  const suggested = Math.round(Math.min(1e9, Math.max(1, current * ratio)));
  return { ...base, suggested, reason: null };
}

/** The settings with the country's search volume set; a country on the "*" row gets a row of its own. */
export function applyCalibration(settings: EstimateSettings, country: string, searchesAt100: number): EstimateSettings {
  const own = settings.countries.some((c) => c.country === country);
  const countries = own
    ? settings.countries.map((c) => (c.country === country ? { ...c, searchesAt100 } : c))
    : [...settings.countries, { country, searchesAt100, playMultiple: volumeFor(settings, country).playMultiple }];
  return { ...settings, countries };
}
