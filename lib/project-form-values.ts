import type { Project } from "@/lib/projects";
import type { ProjectFormValues } from "@/components/projects/project-form";
import { STOREFRONTS } from "@/lib/app-store/keywords";

export function formValues(p: Project | null): ProjectFormValues {
  return {
    id: p?.id,
    name: p?.name ?? "",
    countries: p?.countries ?? [],
    web: p?.web ?? false,
    mobile: p?.mobile ?? true,
    appStore: p?.appStore ?? true,
    googlePlay: p?.googlePlay ?? false,
    appStoreId: p?.appStoreId ?? "",
    playPackage: p?.playPackage ?? "",
    siteIds: p?.siteIds ?? [],
    autoCompetitors: p?.autoCompetitors ?? 10,
  };
}

/** The countries offered as buttons: the App Store countries Parallax knows, by name. */
export function offeredCountries(): Record<string, string> {
  const regions = new Intl.DisplayNames(["en"], { type: "region" });
  return Object.fromEntries(
    Object.keys(STOREFRONTS)
      .map((c) => [c, regions.of(c.toUpperCase()) ?? c.toUpperCase()] as const)
      .sort((a, b) => a[1].localeCompare(b[1]))
  );
}
