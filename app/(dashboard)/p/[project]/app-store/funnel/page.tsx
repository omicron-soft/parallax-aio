import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { subjectInfo } from "@/lib/app-store/queries";
import { funnelHeader } from "@/lib/store-header";
import { periods } from "@/lib/console/funnel";
import { consoleReviews, consoleRows, lastConsoleDay } from "@/lib/console/queries";
import { Page } from "@/components/ui/page";
import { StoreNav } from "@/components/app-store/nav";
import { FunnelView } from "@/components/console/funnel-view";
import { appStoreCalibration } from "@/lib/console/calibration";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { applyCalibrationAction } from "./actions";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ country?: string }> };

const STORE: "app-store" | "google-play" = "app-store";
const LABEL = ({ "app-store": "App Store", "google-play": "Google Play" } as const)[STORE];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const info = await subjectInfo(db, (await params).project);
  return { title: info ? `Funnel · ${LABEL} · ${info.name}` : "Funnel" };
}

/** Our own app's real figures from the store console: seen, visited, downloaded; by source, by country; reviews. */
export default async function FunnelPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  if (!info) redirect("/projects");
  const query = await searchParams;
  const country = info.countries.includes(query.country ?? "") ? query.country! : info.countries[0];
  if (!info.stores.includes(STORE)) redirect(`/p/${subject}`);
  const app = info.ownAppId;
  const lastDay = app ? await lastConsoleDay(db, STORE, app) : null;
  const span = lastDay ? periods(lastDay) : null;
  const [current, previous, reviews] = app && span
    ? await Promise.all([consoleRows(db, STORE, app, ...span.current), consoleRows(db, STORE, app, ...span.previous), consoleReviews(db, STORE, app)])
    : [[], [], app ? await consoleReviews(db, STORE, app) : []];
  const calibration = app && lastDay ? await appStoreCalibration(db, subject, app, country, await getEstimateSettings(db)) : null;
  return (
    <Page
      toolbar={<StoreNav subject={subject} stores={info.stores} store={STORE} view="funnel" countries={info.countries} country={country} />}
      header={funnelHeader(STORE, info.name, lastDay)}
    >
      <FunnelView store={STORE} country={country} current={current} previous={previous} reviews={reviews} lastDay={lastDay} hasApp={Boolean(app)} subject={subject} calibration={calibration} calibrateAction={applyCalibrationAction} />
    </Page>
  );
}
