
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { playApps, playReady, playUpdates } from "@/lib/google-play";
import { playQueriesFor, playSearchReady, playStrongest, playTopFor, type PlayAppRef } from "@/lib/google-play-search";

import { Estimated } from "@/components/app-store/estimated";
import { RatingRing } from "@/components/app-store/score";
import Link from "next/link";
import { ImportanceMark, NO_EARLIER } from "@/components/app-store/importance-mark";
import { LevelFilter } from "@/components/app-store/level-filter";
import { PositionsColumns } from "@/components/app-store/positions-columns";
import { LEVELS_COOKIE, parseLevels } from "@/lib/level-filter";
import { cookies } from "next/headers";
import { storeHeader } from "@/lib/store-header";
import { collectionStatus } from "@/lib/app-store/queries";
import { QueryPicker } from "@/components/app-store/query-picker";
import { StoreNav } from "@/components/app-store/nav";
import { trackedQueries } from "@/lib/app-store/keywords";
import { estimateInstalls, searchesPerDay } from "@/lib/estimate/model";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { installTotals, popularityFor } from "@/lib/estimate/serp";
import { AppMarks, AppName, appearances, type Mark } from "@/components/app-store/app-marks";
import { HighlightApps } from "@/components/app-store/highlight-apps";

import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";

import { EmptyState } from "@/components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { countryName } from "@/components/app-store/nav";

import { refollowPlayAction } from "@/app/(dashboard)/p/actions";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ country?: string; term?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await getProject(db, (await params).project);
  return { title: project ? `Google Play · ${project.name}` : "Google Play" };
}

/** The app's card in Parallax; it links on to Google Play. */
function cardUrl(project: string, pkg: string, country: string): string {
  return `/p/${project}/google-play/app/${encodeURIComponent(pkg)}?country=${country}`;
}

/** Apps of a search as marks that open their Google Play pages. */
function playMarks(apps: PlayAppRef[], country: string, project: string): Mark[] {
  return apps.map((a) => ({ id: a.package, name: a.name, icon: a.icon, href: cardUrl(project, a.package, country) }));
}

export default async function GooglePlayPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const project = await getProject(db, (await params).project);
  if (!project) redirect("/projects");
  const query = await searchParams;
  const country = project.countries.includes(query.country ?? "") ? query.country! : project.countries[0];
  const ready = project.googlePlay && country && (await playReady(db));
  const [apps, updates] = ready ? await Promise.all([playApps(db, project.id, country), playUpdates(db, project.id, country)]) : [[], []];
  const searchReady = ready && (await playSearchReady(db));
  const [searches, strongest] = searchReady
    ? await Promise.all([playQueriesFor(db, project.id, country, project.playPackage), playStrongest(db, project.id, country, project.playPackage)])
    : [[], []];
  const followed = new Set(apps.map((a) => a.package));
  // Importance of each query, for the opportunity score; Google Play has no popularity of its own (App Store autocomplete instead).
  const tracked = searchReady ? await trackedQueries(db, project.id, country) : [];
  const importance = new Map(tracked.map((q) => [q.term, q.importance]));
  // The query levels chosen in the filter (a cookie), and how many queries each level has here.
  const levels = parseLevels((await cookies()).get(LEVELS_COOKIE)?.value);
  const levelCounts = { core: 0, secondary: 0, exploratory: 0 };
  for (const q of tracked) if (q.active && (!q.countries || q.countries.includes(country))) levelCounts[q.importance]++;
  const estimate = await getEstimateSettings(db);
  const [popularity, totals] = searchReady
    ? await Promise.all([popularityFor(db, project.id, country), installTotals(db, project.id, country, "google-play", estimate)])
    : [new Map<string, number>(), new Map<string, number>()];
  const seen = appearances(searches.map((q) => [...playMarks(q.leaders, country, project.id), ...playMarks(q.newInTop10 ?? [], country, project.id)]));
  const status = await collectionStatus(db, project.id, "google-play");
  // The query shown in Top 10: the one in the URL, else the most important, then the most searched, then by name.
  const RANK = { core: 0, secondary: 1, exploratory: 2 } as const;
  const byDefault = [...searches].sort(
    (a, b) =>
      (RANK[importance.get(a.term) ?? "secondary"] - RANK[importance.get(b.term) ?? "secondary"]) ||
      ((popularity.get(b.term) ?? 0) - (popularity.get(a.term) ?? 0)) ||
      a.term.localeCompare(b.term)
  );
  const term = searches.some((q) => q.term === query.term) ? query.term! : byDefault[0]?.term;
  const top = term ? await playTopFor(db, project.id, country, term, project.playPackage) : [];
  const stores = [...(project.appStore ? (["app-store"] as const) : []), ...(project.googlePlay ? (["google-play"] as const) : [])];

  return (
    <Page
      toolbar={country ? <StoreNav subject={project.id} stores={stores} store="google-play" view="positions" countries={project.countries} country={country} /> : undefined}
      header={storeHeader("positions", "google-play", project.name, status)}
    >
      {!project.googlePlay ? (
        <EmptyState illustration="empty-gsc-wait" title="Google Play is off" description="Switch it on in the project settings to follow apps there." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat compact label="Queries" value={searches.length} sub={`in ${countryName(country)}`} />
            <Stat compact
              label="Our app in the top 10"
              value={project.playPackage ? searches.filter((q) => q.ownPosition !== null && q.ownPosition <= 10).length : null}
              sub={project.playPackage ? `of ${searches.length} queries` : "Set our app's Google Play package in the project settings"}
            />
            <Stat compact
              label="Queries with a new app in the top 10"
              value={searches.some((q) => q.newInTop10 !== null) ? searches.filter((q) => q.newInTop10 && q.newInTop10.length > 0).length : null}
              sub={searches.some((q) => q.newInTop10 !== null) ? "Since the reading before" : "After the second daily reading"}
            />
            <Stat compact label="Updates" value={updates.length} sub="Followed apps, last 30 days" />
          </div>

          <Card padded={false}>
            <div className="p-card pb-3">
              <CardHeader
                title={`Queries · ${countryName(country)}`}
                actions={<LevelFilter chosen={[...levels]} counts={levelCounts} />}
                description="The first ten apps per query; hover an app to see every query it is in."
              />
            </div>
            {searches.length === 0 ? (
              <p className="px-card pb-card text-small text-muted-foreground">No readings yet. They arrive with the daily collection.</p>
            ) : (
              <HighlightApps>
              <Table label="Google Play search positions" className="table-fixed">
                <PositionsColumns />
                <TableHead>
                  <tr>
                    <TableHeaderCell>Query</TableHeaderCell>
                    <TableHeaderCell align="right" className="whitespace-normal">Our position</TableHeaderCell>
                    <TableHeaderCell align="right">Results</TableHeaderCell>
                    <TableHeaderCell align="right" className="whitespace-normal">≈ Searches a day</TableHeaderCell>
                    <TableHeaderCell>First ten</TableHeaderCell>
                    <TableHeaderCell>New in top 10</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {searches.filter((q) => levels.has(importance.get(q.term) ?? "secondary")).map((q) => (
                    <TableRow key={q.term}>
                      <TableCell>
                        <span className="flex items-center gap-2">
                          <Link href={`/p/${project.id}/google-play?country=${country}&term=${encodeURIComponent(q.term)}`} className="font-data text-text-strong hover:underline">{q.term}</Link>
                          <ImportanceMark importance={importance.get(q.term)} />
                        </span>
                      </TableCell>
                      <TableCell numeric>
                        {project.playPackage ? (q.ownPosition ?? <span className="text-muted-foreground">not in {q.results}</span>) : <span className="text-muted-foreground">–</span>}
                      </TableCell>
                      <TableCell numeric>{q.results >= 30 ? "30+" : q.results}</TableCell>
                      <TableCell numeric>
                        <Estimated
                          value={popularity.has(q.term) ? searchesPerDay(popularity.get(q.term)!, country, "google-play", estimate) : null}
                          title={popularity.has(q.term) ? `Model: App Store popularity ${popularity.get(q.term)} of 100 × the country's Google Play multiple (Settings → Install estimate).` : "Popularity not scored yet: within the hour."}
                        />
                      </TableCell>
                      <TableCell>
                        <AppMarks dense className="flex-wrap" marks={playMarks(q.leaders, country, project.id)} counts={seen} of={`${searches.length} queries`} />
                      </TableCell>
                      <TableCell>
                        {q.newInTop10 === null ? (
                          <span className="text-muted-foreground" title={NO_EARLIER.title}>{NO_EARLIER.label}</span>
                        ) : q.newInTop10.length ? (
                          <AppMarks dense className="flex-wrap" marks={playMarks(q.newInTop10, country, project.id)} counts={seen} of={`${searches.length} queries`} />
                        ) : (
                          <span className="text-muted-foreground">None</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </HighlightApps>
            )}
          </Card>

          {term && (
            <QueryPicker
              value={term}
              options={byDefault.map((q) => ({ term: q.term, position: project.playPackage ? q.ownPosition : null }))}
              hrefFor={Object.fromEntries(searches.map((q) => [q.term, `/p/${project.id}/google-play?country=${country}&term=${encodeURIComponent(q.term)}`]))}
            />
          )}

          {term && (
            <Card padded={false}>
              <div className="p-card pb-3">
                <CardHeader title={<>Top 10 · <span className="font-data">{term}</span></>} description="Change against the reading before; + is up. Installs a day are a model with a wide range: hover one to see how it was made." />
              </div>
              <Table label={`Top 10 for ${term}`}>
                <TableHead>
                  <tr>
                    <TableHeaderCell align="right">#</TableHeaderCell>
                    <TableHeaderCell>App</TableHeaderCell>
                    <TableHeaderCell align="right">Change</TableHeaderCell>
                    <TableHeaderCell className="text-center">Rating</TableHeaderCell>
                    <TableHeaderCell align="right">≈ Installs a day</TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {top.map((a) => (
                    <TableRow key={a.package}>
                      <TableCell numeric className="w-12">{a.position}</TableCell>
                      <TableCell><AppName name={a.name} icon={a.icon} href={cardUrl(project.id, a.package, country)} strong={a.own} /></TableCell>
                      <TableCell align="right">
                        {a.change === null ? <span className="text-muted-foreground">–</span> : a.change === "new" ? <span className="text-small font-medium text-text-strong">New</span> : a.change === 0 ? <span className="font-data text-muted-foreground">=</span> : <span className={a.change > 0 ? "font-data text-success" : "font-data text-danger"}>{a.change > 0 ? `+${a.change}` : a.change}</span>}
                      </TableCell>
                      <TableCell className="text-center"><RatingRing value={a.rating} /></TableCell>
                      <TableCell numeric>
                        <Estimated estimate={estimateInstalls({ popularity: popularity.get(term) ?? null, position: a.position, rating: a.rating, country, store: "google-play" }, estimate)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
          {strongest.length > 0 && (
            <Card padded={false}>
              <div className="p-card pb-3">
                <CardHeader title="Strongest in search" description="Apps by how many of our queries they are in the top 10 of here. Exploratory queries do not count. Installs a day are a model summed over our queries (Settings → Install estimate). Follow one to read its store page every day." />
              </div>
              <Table label="Strongest in Google Play search" minWidth={640}>
                <TableHead>
                  <tr>
                    <TableHeaderCell>App</TableHeaderCell>
                    <TableHeaderCell align="right">Top 10</TableHeaderCell>
                    <TableHeaderCell align="right">Top 3</TableHeaderCell>
                    <TableHeaderCell align="right">Avg. position</TableHeaderCell>
                    <TableHeaderCell align="right">≈ Installs a day</TableHeaderCell>
                    <TableHeaderCell align="right"><span className="sr-only">Actions</span></TableHeaderCell>
                  </tr>
                </TableHead>
                <TableBody>
                  {strongest.map((s) => (
                    <TableRow key={s.package}>
                      <TableCell title={s.package}>
                        <AppName name={s.name} icon={s.icon} href={cardUrl(project.id, s.package, country)} />
                      </TableCell>
                      <TableCell numeric>{s.inTop10}</TableCell>
                      <TableCell numeric>{s.inTop3}</TableCell>
                      <TableCell numeric>{s.averagePosition.toFixed(1)}</TableCell>
                      <TableCell numeric>
                        <Estimated value={totals.get(s.package) ?? null} title="Model: the sum of its estimates over our queries here (Settings → Install estimate)." />
                      </TableCell>
                      <TableCell align="right">
                        {followed.has(s.package) ? (
                          <span className="text-small text-muted-foreground">Followed</span>
                        ) : (
                          <form action={refollowPlayAction}>
                            <input type="hidden" name="subject" value={project.id} />
                            <input type="hidden" name="country" value={country} />
                            <input type="hidden" name="package" value={s.package} />
                            <button type="submit" className="text-small text-link">Follow</button>
                          </form>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}

        </>
      )}
    </Page>
  );
}
