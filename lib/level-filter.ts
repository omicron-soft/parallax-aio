import type { Importance } from "@/lib/app-store/keywords";

/** The query levels a person chose to see, kept in a cookie so the server filters before the page is drawn. */
export const LEVELS_COOKIE = "parallax-levels";
export const LEVELS: Importance[] = ["core", "secondary", "exploratory"];

/** The chosen levels; every level when nothing (or nothing valid) is chosen. */
export function parseLevels(value: string | undefined): Set<Importance> {
  const chosen = (value ?? "").split(",").filter((v): v is Importance => (LEVELS as string[]).includes(v));
  return new Set(chosen.length ? chosen : LEVELS);
}
