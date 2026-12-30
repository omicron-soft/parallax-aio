import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { collectionStatus, subjectInfo } from "@/lib/app-store/queries";
import { storeHeader } from "@/lib/store-header";
import { searchApps } from "@/lib/app-store/search-apps";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { Page } from "@/components/ui/page";
import { StoreNav } from "@/components/app-store/nav";
import { PerformanceTable } from "@/components/app-store/performance-table";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ country?: string }> };

const STORE: "app-store" | "google-play" = "google-play";
const LABEL = ({ "app-store": "App Store", "google-play": "Google Play" } as const)[STORE];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const info = await subjectInfo(db, (await params).project);
  return { title: info ? `Performance · ${LABEL} · ${info.name}` : "Performance" };
}

/** Search performance of every app in our searches; an app's ranks per query and day are on its card. */
export default async function PerformancePage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  if (!info) redirect("/projects");
  const query = await searchParams;
  const country = info.countries.includes(query.country ?? "") ? query.country! : info.countries[0];
  if (!info.stores.includes(STORE)) redirect(`/p/${subject}`);
  const apps = await searchApps(db, subject, country, STORE, await getEstimateSettings(db));
  return (
    <Page
      toolbar={<StoreNav subject={subject} stores={info.stores} store={STORE} view="performance" countries={info.countries} country={country} />}
      header={storeHeader("performance", STORE, info.name, await collectionStatus(db, subject, STORE))}
    >
      <PerformanceTable apps={apps} subject={subject} store={STORE} country={country} />
    </Page>
  );
}
