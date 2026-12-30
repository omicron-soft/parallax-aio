import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { subjectInfo } from "@/lib/app-store/queries";
import { competitorsReady, monthlyReviews, recentUpdates, stoppedApps, watchList, type MonthlyReviews } from "@/lib/app-store/competitors";
import { StoppedList } from "@/components/app-store/stopped-list";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { stopConsequences } from "@/lib/app-store/stop-consequences";
import { LineChart, OWN, SERIES } from "@/components/app-store/charts";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";

import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { AppName } from "@/components/app-store/app-marks";
import { RatingRing, ScoreRing } from "@/components/app-store/score";
import { Estimated } from "@/components/app-store/estimated";
import { DAYS_IN_MONTH, roughCount } from "@/lib/estimate/model";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { searchApps } from "@/lib/app-store/search-apps";
import { FollowStatus } from "@/components/app-store/follow-status";
import { CompetitorsColumns } from "@/components/app-store/positions-columns";
import { storeHeader } from "@/lib/store-header";
import { collectionStatus } from "@/lib/app-store/queries";
import { Stat } from "@/components/ui/stat";
import { ShowMore } from "@/components/ui/show-more";
import { MORE_ROW } from "@/components/ui/show-more-row";
import { FIRST } from "@/components/app-store/performance-table";
import { AppArtwork, StoreNav, countryName } from "@/components/app-store/nav";
import { WatchForm } from "@/components/app-store/watch-form";
import { rewatchAppAction, unwatchAppAction } from "@/app/(dashboard)/p/actions";
import { formatDay } from "@/lib/format";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ country?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  return { title: info ? `Competitors · ${info.name}` : "Competitors" };
}

function Delta({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">–</span>;
  return <span className={value > 0 ? "text-success" : "text-muted-foreground"}>{value > 0 ? `+${value.toLocaleString("en")}` : value}</span>;
}

export default async function CompetitorsPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  if (!info) redirect("/projects");
  // A project without the App Store has no App Store pages: back to its overview.
  if (!info.stores.includes("app-store")) redirect(`/p/${subject}`);
  const query = await searchParams;
  const country = info.countries.includes(query.country ?? "") ? query.country! : info.countries[0];

  const ready = await competitorsReady(db);
  const [apps, updates, monthly] = ready
    ? await Promise.all([watchList(db, subject, country), recentUpdates(db, subject, country), monthlyReviews(db, subject, country)])
    : [[], [], { months: [], apps: [] } as MonthlyReviews];
  // Computed now from each query's latest reading: visibility across our queries and the traffic model.
  const everyone = ready ? await searchApps(db, subject, country, "app-store", await getEstimateSettings(db)) : [];
  const watched = new Map(apps.map((a) => [a.appId, a]));
  const rated = everyone.map((e) => e.rating).filter((r): r is number => r !== null && r > 0);
  const avgRating = rated.length ? rated.reduce((a, r) => a + r, 0) / rated.length : null;
  const stopped = ready ? await stoppedApps(db, subject, country) : [];
  const byId = new Map(monthly.apps.map((a) => [a.appId, a]));
  const sum = (values: (number | null)[]) => values.reduce<number>((a, v) => a + (v ?? 0), 0);
  // The busiest apps by reviews in the period, our own app always included.
  const charted = [...monthly.apps]
    .sort((a, b) => Number(b.own) - Number(a.own) || sum(b.total) - sum(a.total))
    .slice(0, 6);
  let colour = 0;
  const colours = new Map(charted.map((a) => [a.appId, a.own ? OWN : SERIES[colour++ % SERIES.length]]));
  // A three-month rolling average rating, so a month with two reviews does not swing the line.
  const rolling = (a: MonthlyReviews["apps"][number]) =>
    monthly.months.map((_, i) => {
      let n = 0;
      let total = 0;
      for (let j = Math.max(0, i - 2); j <= i; j++) {
        for (const s of [1, 2, 3, 4, 5] as const) {
          const c = a.stars[s][j];
          if (c) {
            n += c;
            total += s * c;
          }
        }
      }
      return n >= 3 ? total / n : null;
    });

  return (
    <Page
      toolbar={<StoreNav subject={subject} stores={info.stores} store="app-store" view="competitors" countries={info.countries} country={country} />}
      header={storeHeader("competitors", "app-store", info.name, await collectionStatus(db, subject, "app-store"))}
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat compact label="Apps in our searches" value={everyone.length} sub={`in ${countryName(country)}`} />
        <Stat compact label="Followed" value={everyone.filter((e) => e.followed).length} sub="Read every day: ratings and updates" />
        <Stat compact label="Updates" value={updates.length} sub="Followed apps, last 30 days" />
        <Stat compact label="Average rating" value={avgRating !== null ? avgRating.toFixed(2) : null} sub="Of these apps, in this store" />
      </div>

      <Card padded={false}>
        <div className="p-card pb-3">
          <CardHeader
            title={`Apps in our searches · ${countryName(country)}`}
            description="Every app in the top 10 of our queries here, plus ours and the followed, most visible first."
          />
        </div>
        {everyone.length === 0 ? (
          <p className="px-card pb-card text-small text-muted-foreground">The first daily collection fills this list.</p>
        ) : (
          <ShowMore total={everyone.length} shown={FIRST}>
          <Table label="Apps in our searches" className="table-fixed">
            <CompetitorsColumns />
            <TableHead>
              <tr>
                <TableHeaderCell>App</TableHeaderCell>
                <TableHeaderCell className="text-center">Rating</TableHeaderCell>
                <TableHeaderCell align="right">Ratings</TableHeaderCell>
                <TableHeaderCell align="right" title="New ratings in 7 and in 30 days">New, 7 / 30 d</TableHeaderCell>
                <TableHeaderCell className="text-center">Visibility</TableHeaderCell>
                <TableHeaderCell align="right" title="Estimated search traffic a month">≈ Traffic / mo</TableHeaderCell>
                <TableHeaderCell align="right" title="Reviews in the last 12 months, followed apps">Reviews, 12 mo</TableHeaderCell>
                <TableHeaderCell>Updated</TableHeaderCell>
                <TableHeaderCell align="right"><span className="sr-only">Actions</span></TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {everyone.map((e, i) => {
                const w = watched.get(e.id);
                return (
                  <TableRow key={e.id} className={i >= FIRST ? MORE_ROW : undefined}>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <AppName name={w?.name ?? e.name} icon={w?.iconUrl ?? e.icon} href={`/p/${subject}/app-store/app/${e.id}?country=${country}`} strong={Boolean(w)} />
                        <div className="flex min-w-0 flex-col pl-8">
                          <span className="flex items-center gap-2 text-caption text-muted-foreground">
                            <FollowStatus origin={w?.origin} />
                            {w?.seller && <span className="truncate">{w.seller}</span>}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-center"><RatingRing value={w?.rating ?? e.rating} /></TableCell>
                    <TableCell numeric>{(w?.ratingCount ?? e.ratings)?.toLocaleString("en") ?? "–"}</TableCell>
                    <TableCell numeric className="whitespace-nowrap">
                      {w ? (
                        <>
                          <Delta value={w.ratings7} /> <span className="text-muted-foreground">/</span> <Delta value={w.ratings30} />
                        </>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center"><ScoreRing value={e.visibility} kind="visibility" /></TableCell>
                    <TableCell numeric>
                      <Estimated
                        value={e.traffic ? e.traffic.visits * DAYS_IN_MONTH : null}
                        title={e.traffic ? `Model: visits from ${e.traffic.queries} of our queries here, ≈${roughCount(e.traffic.installs * DAYS_IN_MONTH)} installs a month (Settings → Install estimate).` : "Not in the first 30 of our queries here, or no popularity yet"}
                      />
                    </TableCell>
                    <TableCell numeric>
                      {w ? sum(byId.get(e.id)?.total.slice(-12) ?? []).toLocaleString("en") : <span className="text-muted-foreground">–</span>}
                    </TableCell>
                    <TableCell className="font-data whitespace-nowrap">
                      {w?.versionDate ? formatDay(w.versionDate) : <span className="text-muted-foreground">–</span>}
                    </TableCell>
                    <TableCell align="right">
                      {w && w.origin !== "own" && (
                        <ConfirmAction
                          action={unwatchAppAction}
                          fields={{ subject, country, appId: e.id }}
                          trigger="Stop"
                          triggerTitle="Stop following in this country"
                          title={`Stop following ${w.name ?? `app ${e.id}`} in ${countryName(country)}?`}
                          confirmLabel="Stop following"
                          consequences={stopConsequences(countryName(country), "Stopped in")}
                        />
                      )}
                      {!w && (
                        <form action={rewatchAppAction}>
                          <input type="hidden" name="subject" value={subject} />
                          <input type="hidden" name="country" value={country} />
                          <input type="hidden" name="appId" value={e.id} />
                          <button type="submit" className="text-small text-link">Follow</button>
                        </form>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </ShowMore>
        )}
      </Card>

      {charted.length > 0 && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <Card>
            <CardHeader
              title="Review activity"
              description="Reviews per month in this country's store, the busiest apps. More reviews mostly means more users. A gap: older than the 500 reviews the store still serves."
            />
            <LineChart
              labels={monthly.months}
              unit="reviews"
              series={charted.map((a) => ({ name: a.name, colour: colours.get(a.appId)!, values: a.total, strong: a.own }))}
            />
          </Card>
          <Card>
            <CardHeader title="Rating trend" description="Average stars of new reviews, over three months at a time. A falling line is unhappy users." />
            <LineChart
              labels={monthly.months}
              unit="stars"
              min={1}
              legendTotals={false}
              series={charted.map((a) => ({ name: a.name, colour: colours.get(a.appId)!, values: rolling(a), strong: a.own }))}
            />
          </Card>
        </div>
      )}

      <Card>
        <CardHeader
          title="New versions, last 30 days"
          description="Release notes as the developers wrote them, in this country's store."
        />
        {updates.length === 0 ? (
          <Card variant="dashed">
            <p className="text-small text-muted-foreground">
              No new versions seen yet. Versions released before the first collection are listed in each app&apos;s history.
            </p>
          </Card>
        ) : (
          <ul className="flex flex-col divide-y divide-border-soft">
            {updates.map((u) => (
              <li key={`${u.appId}-${u.version}`} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                <AppArtwork src={u.iconUrl} />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-small">
                    <Link href={`/p/${subject}/app-store/app/${u.appId}?country=${country}`} className="font-medium text-text-strong hover:underline">
                      {u.name}
                    </Link>{" "}
                    <span className="font-data text-muted-foreground">
                      {u.version}
                      {u.releasedAt ? ` · ${formatDay(u.releasedAt)}` : ""}
                    </span>
                  </p>
                  {u.notes && <p className="line-clamp-3 text-small whitespace-pre-line text-text">{u.notes}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {stopped.length > 0 && (
        <Card>
          <CardHeader title={`Stopped in ${countryName(country)}`} description="Not collected here any more. Their history stays; follow one again to resume from the next daily collection." />
          <StoppedList
            items={stopped.map((a) => ({ key: a.appId, name: a.name, iconUrl: a.iconUrl, fields: { appId: a.appId } }))}
            action={rewatchAppAction}
            hidden={{ subject, country }}
          />
        </Card>
      )}

      <Card>
        <CardHeader title="Follow another app" description="It is followed in every country of this product from the next daily collection." />
        <WatchForm subject={subject} />
      </Card>
    </Page>
  );
}
