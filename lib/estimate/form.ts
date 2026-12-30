import { normaliseEstimate, type EstimateSettings } from "./model";

const num = (v: FormDataEntryValue | null) => (v === null || String(v).trim() === "" ? NaN : Number(String(v).replace(",", ".")));

/** Builds the model from the Settings form; rows left empty are dropped. */
export function estimateFromForm(form: FormData): EstimateSettings {
  const all = (k: string) => form.getAll(k);
  const countries = all("countryCode")
    .map((code, i) => ({ country: String(code).trim().toLowerCase(), searchesAt100: num(all("countrySearches")[i] ?? null), playMultiple: num(all("countryPlay")[i] ?? null) }))
    .filter((c) => c.country && Number.isFinite(c.searchesAt100));
  const ratingFactors = all("ratingStars")
    .map((r, i) => ({ rating: num(r), factor: num(all("ratingFactor")[i] ?? null) }))
    .filter((p) => Number.isFinite(p.rating) && Number.isFinite(p.factor));
  return normaliseEstimate({
    searchesAt5: num(form.get("searchesAt5")),
    countries,
    tapShare: Array.from({ length: 10 }, (_, i) => num(form.get(`tap${i + 1}`))),
    tapShareAfter10: num(form.get("tapAfter10")),
    installShare: { "app-store": num(form.get("installAppStore")), "google-play": num(form.get("installPlay")) },
    ratingFactors,
    unratedFactor: num(form.get("unratedFactor")),
    uncertainty: num(form.get("uncertainty")),
  });
}
