import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { collectionStatus, competitorsFor, historyFor, listingChangesFor, queriesFor, subjectInfo, topFor, type AppRef, type TopApp } from "@/lib/app-store/queries";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Pill } from "@/components/ui/pill";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { PositionChart } from "@/components/app-store/position-chart";
import { QueryPicker } from "@/components/app-store/query-picker";
import { AppMarks, AppName, appearances, type Mark } from "@/components/app-store/app-marks";
import { HighlightApps } from "@/components/app-store/highlight-apps";
import { ImportanceMark, NO_EARLIER } from "@/components/app-store/importance-mark";
import { LevelFilter } from "@/components/app-store/level-filter";
import { PositionsColumns } from "@/components/app-store/positions-columns";
import { LEVELS_COOKIE, parseLevels } from "@/lib/level-filter";
import { cookies } from "next/headers";
import { storeHeader } from "@/lib/store-header";
import { Estimated } from "@/components/app-store/estimated";
import { estimateInstalls, searchesPerDay } from "@/lib/estimate/model";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { installTotals, popularityFor } from "@/lib/estimate/serp";
import { StoreNav, countryName } from "@/components/app-store/nav";
import { trackedQueries } from "@/lib/app-store/keywords";
import { ExternalLinkIcon } from "@/components/icons";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = {
  params: Promise<{ project: string }>;
  searchParams: Promise<{ country?: string; term?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  return { title: info ? `App Store · ${info.name}` : "App Store" };
}

function href(subject: string, country: string, term?: string): string {
  const q = new URLSearchParams({ country });
  if (term) q.set("term", term);
  return `/p/${subject}/app-store?${q}`;
}

/** Apps of a search as marks that open their pages in Parallax. */
function marksOf(apps: AppRef[], subject: string, country: string): Mark[] {
  return apps.map((a) => ({ id: a.appId, name: a.name, icon: a.icon, href: `/p/${subject}/app-store/app/${a.appId}?country=${country}` }));
}

const RANK = { core: 0, secondary: 1, exploratory: 2 } as const;

function Change({ change }: { change: TopApp["change"] }) {
  if (change === null) return <span className="text-muted-foreground">–</span>;
  if (change === "new") return <Pill tone="brand">New</Pill>;
  if (change === 0) return <span className="font-data text-muted-foreground">=</span>;
  return (
    <span className={cn("font-data", change > 0 ? "text-success" : "text-danger")}>
      {change > 0 ? `+${change}` : change}
    </span>
  );
}

export default async function AppStoreSubjectPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  if (!info) redirect("/projects");
  // A project without the App Store has no App Store pages: back to its overview.
  if (!info.stores.includes("app-store")) redirect(`/p/${subject}`);

  const query = await searchParams;
  const country = info.countries.includes(query.country ?? "") ? query.country! : info.countries[0];
  const tracked = (await trackedQueries(db, subject, country)).filter((q) => q.active);
  const [status, queries, competitors, changes] = await Promise.all([
    collectionStatus(db, subject),
    queriesFor(db, subject, country),
    competitorsFor(db, subject, country),
    listingChangesFor(db, country),
  ]);
  // Unless the URL names a query: the most important one, then where our app ranks best, then the best opportunity, then by name.
  const importance = new Map(tracked.map((q) => [q.term, RANK[q.importance] ?? 1]));
  const level = new Map(tracked.map((q) => [q.term, q.importance]));
  // The query levels chosen in the filter (a cookie), and how many queries each level has here.
  const levels = parseLevels((await cookies()).get(LEVELS_COOKIE)?.value);
  const shownLevel = (q: { term: string }) => levels.has(level.get(q.term) ?? "secondary");
  const levelCounts = { core: 0, secondary: 0, exploratory: 0 };
  for (const q of tracked) if (!q.countries || q.countries.includes(country)) levelCounts[q.importance]++;
  const opportunity = new Map(tracked.map((q) => [q.term, q.opportunity ?? -1]));
  const byDefault = [...queries].sort(
    (a, b) =>
      (importance.get(a.term) ?? 1) - (importance.get(b.term) ?? 1) ||
      (a.ownPosition ?? Infinity) - (b.ownPosition ?? Infinity) ||
      (opportunity.get(b.term) ?? -1) - (opportunity.get(a.term) ?? -1) ||
      a.term.localeCompare(b.term)
  );
  const term = queries.some((q) => q.term === query.term) ? query.term! : byDefault[0]?.term;
  // Followed here but not read yet, e.g. added after this hour's run started.
  const waiting = tracked
    .filter((q) => (!q.countries || q.countries.includes(country)) && !queries.some((r) => r.term === q.term))
    .sort((a, b) => a.term.localeCompare(b.term));
  const [estimate, popularity] = await Promise.all([getEstimateSettings(db), popularityFor(db, subject, country)]);
  const totals = await installTotals(db, subject, country, "app-store", estimate);
  const [top, history] = term
    ? await Promise.all([topFor(db, subject, country, term), historyFor(db, subject, country, term)])
    : [[], { days: [], series: [] }];

  // How many queries each app shows up in, in this table: its first five or its newcomers.
  const seen = appearances(queries.map((q) => [...marksOf(q.leaders, subject, country), ...marksOf(q.newInTop10 ?? [], subject, country)]));
  const inTop10 = info.ownAppId ? queries.filter((q) => q.ownPosition !== null && q.ownPosition <= 10).length : null;
  const newEntries = queries.filter((q) => q.newInTop10 && q.newInTop10.length > 0).length;
  const firstReading = queries.every((q) => q.newInTop10 === null);
  const changes30 = changes.filter((c) => c.recent).length;

  return (
    <Page
      toolbar={<StoreNav subject={subject} stores={info.stores} store="app-store" view="positions" countries={info.countries} country={country} />}
      header={storeHeader("positions", "app-store", info.name, status)}
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat compact label="Queries" value={queries.length} sub={waiting.length ? `in ${countryName(country)}, ${waiting.length} more waiting` : `in ${countryName(country)}`} />
        <Stat compact
          label="Our app in the top 10"
          value={inTop10}
          sub={info.ownAppId ? `of ${queries.length} queries` : "Set our app's App Store ID in the project settings"}
        />
        <Stat compact label="Queries with a new app in the top 10" value={firstReading ? null : newEntries} sub={firstReading ? "After the second daily reading" : "Since the reading before"} />
        <Stat compact label="Listing changes" value={changes30} sub="Top-10 apps, last 30 days" />
      </div>

      <Card padded={false}>
        <div className="p-card pb-3">
          <CardHeader
            title={`Queries · ${countryName(country)}`}
            actions={<LevelFilter chosen={[...levels]} counts={levelCounts} />}
            description="The first ten apps per query; hover an app to see every query it is in."
          />
        </div>
        <HighlightApps>
        <Table label="Queries" className="table-fixed">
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
            {queries.filter(shownLevel).map((q) => (
              <TableRow key={q.term} className={cn(q.term === term && "bg-surface-active")}>
                <TableCell>
                  <span className="flex items-center gap-2">
                    <Link href={href(subject, country, q.term)} className="font-data text-text-strong hover:underline">
                      {q.term}
                    </Link>
                    <ImportanceMark importance={level.get(q.term)} />
                  </span>
                </TableCell>
                <TableCell numeric>{info.ownAppId ? (q.ownPosition ?? <span className="text-muted-foreground">not in {q.results}</span>) : <span className="text-muted-foreground">–</span>}</TableCell>
                <TableCell numeric>{q.results}</TableCell>
                <TableCell numeric>
                  <Estimated
                    value={popularity.has(q.term) ? searchesPerDay(popularity.get(q.term)!, country, "app-store", estimate) : null}
                    title={popularity.has(q.term) ? `Model: popularity ${popularity.get(q.term)} of 100 on the country's log scale (Settings → Install estimate).` : "Popularity not scored yet: within the hour."}
                  />
                </TableCell>
                <TableCell>
                  {q.leaders.length ? <AppMarks dense className="flex-wrap" marks={marksOf(q.leaders, subject, country)} counts={seen} of={`${queries.length} queries`} /> : <span className="text-muted-foreground">No results</span>}
                </TableCell>
                <TableCell>
                  {q.newInTop10 === null ? (
                    <span className="text-muted-foreground" title={NO_EARLIER.title}>{NO_EARLIER.label}</span>
                  ) : q.newInTop10.length ? (
                    <AppMarks dense className="flex-wrap" marks={marksOf(q.newInTop10, subject, country)} counts={seen} of={`${queries.length} queries`} />
                  ) : (
                    <span className="text-muted-foreground">None</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {waiting.filter(shownLevel).map((q) => (
              <TableRow key={q.term}>
                <TableCell>
                  <span className="font-data text-text-strong">{q.term}</span>
                </TableCell>
                <TableCell colSpan={5} className="text-muted-foreground">
                  Waiting for its first reading, within 10 minutes.
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        </HighlightApps>
      </Card>

      {term && (
        <QueryPicker
          value={term}
          options={byDefault.map((q) => ({ term: q.term, position: info.ownAppId ? q.ownPosition : null }))}
          hrefFor={Object.fromEntries(queries.map((q) => [q.term, href(subject, country, q.term)]))}
        />
      )}

      {term && (
        <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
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
                  <TableHeaderCell align="right">Rating</TableHeaderCell>
                  <TableHeaderCell align="right">Ratings</TableHeaderCell>
                  <TableHeaderCell align="right">≈ Installs a day</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {top.map((a) => (
                  <TableRow key={a.appId}>
                    <TableCell numeric className="w-12">{a.position}</TableCell>
                    <TableCell className={cn(a.own && "font-medium text-text-strong")}>
                      <AppName name={a.name} icon={a.icon} href={`/p/${subject}/app-store/app/${a.appId}?country=${country}`} strong={a.own} />
                    </TableCell>
                    <TableCell align="right"><Change change={a.change} /></TableCell>
                    <TableCell numeric>{a.rating?.toFixed(2) ?? "–"}</TableCell>
                    <TableCell numeric>{a.ratings?.toLocaleString("en") ?? "–"}</TableCell>
                    <TableCell numeric>
                      <Estimated estimate={estimateInstalls({ popularity: popularity.get(term!) ?? null, position: a.position, rating: a.rating, country, store: "app-store" }, estimate)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          <Card padded={false}>
            <div className="p-card pb-3">
              <CardHeader title="Strongest competitors" description="Apps by how many of our queries they are in the top 10 of. Exploratory queries do not count." />
            </div>
            <Table label="Strongest competitors">
              <TableHead>
                <tr>
                  <TableHeaderCell>App</TableHeaderCell>
                  <TableHeaderCell align="right">Top 10</TableHeaderCell>
                  <TableHeaderCell align="right">Top 3</TableHeaderCell>
                  <TableHeaderCell align="right">Avg. position</TableHeaderCell>
                  <TableHeaderCell align="right">≈ Installs a day</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {competitors.map((c) => (
                  <TableRow key={c.appId}>
                    <TableCell>
                      <AppName name={c.name} icon={c.icon} href={`/p/${subject}/app-store/app/${c.appId}?country=${country}`} />
                    </TableCell>
                    <TableCell numeric>{c.inTop10}</TableCell>
                    <TableCell numeric>{c.inTop3}</TableCell>
                    <TableCell numeric>{c.averagePosition.toFixed(1)}</TableCell>
                    <TableCell numeric>
                      <Estimated value={totals.get(c.appId) ?? null} title="Model: the sum of its estimates over our queries here (Settings → Install estimate)." />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </div>
      )}

      {term && (
        <Card>
          <CardHeader title={<>Position history · <span className="font-data">{term}</span></>} description="The current top 5 and our app; 1 is the best position." />
          {history.days.length < 2 ? (
            <Card variant="dashed">
              <p className="text-small text-muted-foreground">
                One reading so far ({history.days[0] ? formatDay(history.days[0]) : "–"}). The history starts with the next daily collection.
              </p>
            </Card>
          ) : (
            <PositionChart days={history.days} series={history.series} />
          )}
        </Card>
      )}

      <Card padded={false}>
        <div className="p-card pb-3">
          <CardHeader title="Listing changes" description="Name, price, version or description changes of apps that were in a top 10, last 90 days." />
        </div>
        {changes.length === 0 ? (
          <p className="px-card pb-card text-small text-muted-foreground">No changes seen yet.</p>
        ) : (
          <Table label="Listing changes" minWidth={720}>
            <TableHead>
              <tr>
                <TableHeaderCell>Seen</TableHeaderCell>
                <TableHeaderCell>App</TableHeaderCell>
                <TableHeaderCell>Changed</TableHeaderCell>
                <TableHeaderCell align="right">Store</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {changes.map((c) => (
                <TableRow key={`${c.appId}-${new Date(c.seen).toISOString()}`}>
                  <TableCell className="font-data whitespace-nowrap">{formatDay(c.seen)}</TableCell>
                  <TableCell><AppName name={c.name} icon={c.icon} href={`/p/${subject}/app-store/app/${c.appId}?country=${country}`} /></TableCell>
                  <TableCell>{c.changes.join(" · ")}</TableCell>
                  <TableCell align="right">
                    {c.url && (
                      <a href={c.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-link">
                        Open <ExternalLinkIcon />
                      </a>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </Page>
  );
}
