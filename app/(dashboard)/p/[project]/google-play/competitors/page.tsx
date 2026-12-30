import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { playApps, playReady, playUpdates, stoppedPlayApps } from "@/lib/google-play";
import { playSearchReady } from "@/lib/google-play-search";

import { Estimated } from "@/components/app-store/estimated";
import { RatingRing, ScoreRing } from "@/components/app-store/score";
import { StoreNav } from "@/components/app-store/nav";
import { searchApps } from "@/lib/app-store/search-apps";
import { FollowStatus } from "@/components/app-store/follow-status";
import { CompetitorsColumns } from "@/components/app-store/positions-columns";
import { storeHeader } from "@/lib/store-header";
import { collectionStatus } from "@/lib/app-store/queries";
import { Stat } from "@/components/ui/stat";
import { ShowMore } from "@/components/ui/show-more";
import { MORE_ROW } from "@/components/ui/show-more-row";
import { FIRST } from "@/components/app-store/performance-table";
import { DAYS_IN_MONTH, roughCount } from "@/lib/estimate/model";

import { getEstimateSettings } from "@/lib/estimate/settings";

import { AppName } from "@/components/app-store/app-marks";

import { StoppedList } from "@/components/app-store/stopped-list";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { stopConsequences } from "@/lib/app-store/stop-consequences";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";

import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { AppArtwork, countryName } from "@/components/app-store/nav";
import { LineChart, OWN, SERIES } from "@/components/app-store/charts";
import { PlayFollowForm } from "@/components/google-play/follow-form";
import { refollowPlayAction, unfollowPlayAction } from "@/app/(dashboard)/p/actions";
import { formatDay } from "@/lib/format";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ country?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await getProject(db, (await params).project);
  return { title: project ? `Google Play · ${project.name}` : "Google Play" };
}

/** The app's card in Parallax; it links on to Google Play. */
function cardUrl(project: string, pkg: string, country: string): string {
  return `/p/${project}/google-play/app/${encodeURIComponent(pkg)}?country=${country}`;
}

function Delta({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">–</span>;
  return <span className={value > 0 ? "text-success" : "text-muted-foreground"}>{value > 0 ? `+${value.toLocaleString("en")}` : value.toLocaleString("en")}</span>;
}

export default async function GooglePlayCompetitorsPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const project = await getProject(db, (await params).project);
  if (!project) redirect("/projects");
  const query = await searchParams;
  const country = project.countries.includes(query.country ?? "") ? query.country! : project.countries[0];
  const ready = project.googlePlay && country && (await playReady(db));
  const [apps, updates, stopped] = ready
    ? await Promise.all([playApps(db, project.id, country), playUpdates(db, project.id, country), stoppedPlayApps(db, project.id, country)])
    : [[], [], []];
  const searchReady = ready && (await playSearchReady(db));
  // Computed now from each query's latest Google Play reading: visibility across our queries and the traffic model.
  const everyone = searchReady ? await searchApps(db, project.id, country, "google-play", await getEstimateSettings(db)) : [];
  const watched = new Map(apps.map((a) => [a.package, a]));
  const rated = everyone.map((e) => e.rating).filter((r): r is number => r !== null && r > 0);
  const avgRating = rated.length ? rated.reduce((a, r) => a + r, 0) / rated.length : null;
  const stores = [...(project.appStore ? (["app-store"] as const) : []), ...(project.googlePlay ? (["google-play"] as const) : [])];
  const days = [...new Set(apps.flatMap((a) => a.history.map((h) => h.day)))].sort();
  let colour = 0;
  const colours = new Map(apps.map((a) => [a.package, a.origin === "own" ? OWN : SERIES[colour++ % SERIES.length]]));

  return (
    <Page
      toolbar={country ? <StoreNav subject={project.id} stores={stores} store="google-play" view="competitors" countries={project.countries} country={country} /> : undefined}
      header={storeHeader("competitors", "google-play", project.name, await collectionStatus(db, project.id, "google-play"))}
    >
      {!project.googlePlay ? (
        <EmptyState illustration="empty-gsc-wait" title="Google Play is off" description="Switch it on in the project settings to follow apps there." />
      ) : (
        <>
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
              <p className="px-card pb-card text-small text-muted-foreground">No readings yet.</p>
            ) : (
              <ShowMore total={everyone.length} shown={FIRST}>
          <Table label="Apps in our searches" className="table-fixed">
                <CompetitorsColumns />
                <TableHead>
                  <tr>
                    <TableHeaderCell>App</TableHeaderCell>
                    <TableHeaderCell className="text-center">Rating</TableHeaderCell>
                    <TableHeaderCell align="right">Ratings</TableHeaderCell>
                    <TableHeaderCell align="right" title="New ratings in 7 and in 30 days, worldwide">New, 7 / 30 d</TableHeaderCell>
                    <TableHeaderCell className="text-center">Visibility</TableHeaderCell>
                    <TableHeaderCell align="right" title="Estimated search traffic a month">≈ Traffic / mo</TableHeaderCell>
                    <TableHeaderCell align="right">Installs</TableHeaderCell>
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
                            <AppName name={w?.name ?? e.name} icon={w?.iconUrl ?? e.icon} href={cardUrl(project.id, e.id, country)} strong={Boolean(w)} />
                            <div className="flex min-w-0 flex-col pl-8">
                              <span className="flex items-center gap-2 text-caption text-muted-foreground">
                                <FollowStatus origin={w?.origin} />
                                {w?.developer && <span className="truncate">{w.developer}</span>}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-center"><RatingRing value={w?.score ?? e.rating} /></TableCell>
                        <TableCell numeric>{(w?.ratings ?? e.ratings)?.toLocaleString("en") ?? "–"}</TableCell>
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
                        <TableCell numeric>{w?.installs ?? "–"}</TableCell>
                        <TableCell className="font-data whitespace-nowrap">
                          {w?.updatedAt ? formatDay(w.updatedAt) : <span className="text-muted-foreground">–</span>}
                        </TableCell>
                        <TableCell align="right">
                          {w && w.origin !== "own" && (
                            <ConfirmAction
                              action={unfollowPlayAction}
                              fields={{ subject: project.id, country, package: e.id }}
                              trigger="Stop"
                              triggerTitle="Stop following in this country"
                              title={`Stop following ${w.name ?? e.id} in ${countryName(country)}?`}
                              confirmLabel="Stop following"
                              consequences={stopConsequences(countryName(country), "Stopped in", undefined, "play")}
                            />
                          )}
                          {!w && (
                            <form action={refollowPlayAction}>
                              <input type="hidden" name="subject" value={project.id} />
                              <input type="hidden" name="country" value={country} />
                              <input type="hidden" name="package" value={e.id} />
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

          {days.length >= 2 && (
            <Card>
              <CardHeader title="Ratings over time" description="All ratings ever given, worldwide (Google Play does not split them by country), from the daily snapshots. Their rise is the closest public sign of growth." />
              <LineChart
                labels={days}
                format={(d) => formatDay(d)}
                unit="ratings"
                legendTotals={false}
                series={apps.map((a) => {
                  const byDay = new Map(a.history.map((h) => [h.day, h.ratings]));
                  return { name: a.name ?? a.package, colour: colours.get(a.package)!, values: days.map((d) => byDay.get(d) ?? null), strong: a.origin === "own" };
                })}
              />
            </Card>
          )}

          <Card>
            <CardHeader title="Updates, last 30 days" description="What the developers wrote under What's new, in this country's store." />
            {updates.length === 0 ? (
              <p className="text-small text-muted-foreground">No updates seen yet.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border-soft">
                {updates.map((u) => (
                  <li key={`${u.package}-${new Date(u.updatedAt).toISOString()}`} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                    <AppArtwork src={u.iconUrl} />
                    <div className="flex min-w-0 flex-col gap-1">
                      <p className="text-small">
                        <Link href={cardUrl(project.id, u.package, country)} className="font-medium text-text-strong hover:underline">{u.name}</Link>{" "}
                        <span className="font-data text-muted-foreground">{u.version ?? ""} · {formatDay(u.updatedAt)}</span>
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
              <CardHeader title={`Stopped in ${countryName(country)}`} description="Not read here any more. Their history stays; follow one again to resume from the next daily collection." />
              <StoppedList
                items={stopped.map((a) => ({ key: a.package, name: a.name, iconUrl: a.iconUrl, fields: { package: a.package } }))}
                action={refollowPlayAction}
                hidden={{ subject: project.id, country }}
              />
            </Card>
          )}

          <Card>
            <CardHeader
              title="Follow an app"
              description={
                <>
                  Paste its Google Play link or package name. Our own app is set in the <Link href={`/p/${project.id}/settings`} className="text-link">project settings</Link>.
                </>
              }
            />
            <PlayFollowForm subject={project.id} />
          </Card>
        </>
      )}
    </Page>
  );
}
