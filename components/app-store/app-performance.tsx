import Link from "next/link";
import { db } from "@/lib/db";
import { bandsOf, BANDS, countryGrid, dateGrid, moves, type Store } from "@/lib/app-store/performance";
import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { countryName } from "@/components/app-store/nav";
import { BandBars, Heatmap, Sparkline } from "@/components/app-store/charts";
import { CountryCode } from "@/components/projects/flag";
import { Estimated } from "@/components/app-store/estimated";
import { formatDay } from "@/lib/format";
import { DAYS_IN_MONTH, explain, roughCount } from "@/lib/estimate/model";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { appTrafficByTerm, sumTraffic } from "@/lib/estimate/serp";

/**
 * How visible one app is across the project's queries, in one store: visibility and its
 * trend, queries in the top 10, search traffic, queries by rank, Query × day and Query ×
 * country with visits a month, and the big moves. Part of every app card.
 */
export async function AppPerformance({ subject, store, appId, country, countries }: { subject: string; store: Store; appId: string; country: string; countries: string[] }) {
  const depth = store === "app-store" ? 200 : 30;
  const [grid, byCountry] = await Promise.all([dateGrid(db, subject, country, appId, 30, store), countryGrid(db, subject, countries, appId, store)]);
  if (!grid.rows.length) return null;
  const settings = await getEstimateSettings(db);
  const perCountry = new Map(await Promise.all(countries.map(async (c) => [c, await appTrafficByTerm(db, subject, c, store, appId, settings)] as const)));
  const here = perCountry.get(country) ?? new Map();
  const traffic = sumTraffic(here);
  const everywhere = (term: string) => [...perCountry.values()].reduce((sum, m) => sum + (m.get(term)?.visits ?? 0), 0);
  const bands = bandsOf(grid);
  const big = moves(grid);
  const last = bands.visibility.at(-1) ?? null;
  const ranked = grid.rows.filter((r) => r.cells.at(-1) !== null && r.cells.at(-1) !== undefined).length;
  const top10 = grid.rows.filter((r) => (r.cells.at(-1) ?? 999) <= 10).length;
  return (
    <>
      <h2 className="mt-2 text-[17px] font-medium text-text-strong">Performance in {store === "app-store" ? "the App Store" : "Google Play"} · {countryName(country)}</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Visibility" value={last} sub={<span className="flex items-center gap-2"><Sparkline values={bands.visibility} /> 100 = first for every query</span>} />
            <Stat label="Queries in the top 10" value={top10} sub={`of ${grid.rows.length} in ${countryName(country)}; shows in ${ranked}`} />
            <Stat
              label="≈ Search traffic a month"
              value={traffic.queries ? `≈${roughCount(traffic.visits * DAYS_IN_MONTH)}` : null}
              sub={traffic.queries ? `visits from ${traffic.queries} of our queries; ≈${roughCount(traffic.installs * DAYS_IN_MONTH)} installs. A model.` : "Needs popularity scores and positions"}
            />
            <Stat label="Big moves" value={grid.columns.length >= 2 ? big.length : null} sub={grid.columns.length >= 2 ? "5 places or more since the reading before" : "After the second daily reading"} />
          </div>

          <Card>
            <CardHeader title="Queries by rank" description="How many of the followed queries the app holds at each rank, per day. Green at the bottom is what you want to grow." />
            <BandBars days={bands.days} counts={bands.counts} order={BANDS} format={(d) => formatDay(d)} />
          </Card>

          <Card>
            <CardHeader title="Query × day" description={`The app's position per query in ${countryName(country)}, last 30 days. A dash: not in the first ${depth} that day. Visits a month: a model from the latest position (hover for how).`} />
            <Heatmap
              depth={depth}
              columns={grid.columns}
              rows={grid.rows}
              columnLabel={(d) => formatDay(d)}
              trailing={{
                label: "≈ Visits a month",
                cell: (term) => {
                  const e = here.get(term);
                  return e ? <Estimated value={e.visits * DAYS_IN_MONTH} title={explain(e)} /> : <Estimated value={null} title="Not in its first 30 here, or no popularity yet" />;
                },
              }}
            />
          </Card>

          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card>
              <CardHeader title="Query × country" description="Latest position in every country of the project. Empty: the query is not followed there." />
              <Heatmap
                depth={depth}
                columns={byCountry.columns}
                rows={byCountry.rows}
                columnLabel={(c) => <CountryCode code={c} />}
                trailing={{
                  label: "≈ Visits a month",
                  cell: (term) => {
                    const v = everywhere(term);
                    return <Estimated value={v > 0 ? v * DAYS_IN_MONTH : null} title="Model: visits from this query, summed over the countries" />;
                  },
                }}
              />
            </Card>
            <Card padded={false} className="self-start">
              <div className="p-card pb-3">
                <CardHeader title="Big moves" description={`Since the reading before: 5 places or more, or in or out of the first ${depth}.`} />
              </div>
              {big.length === 0 ? (
                <p className="px-card pb-card text-small text-muted-foreground">{grid.columns.length >= 2 ? "Nothing moved that much." : "Needs two daily readings."}</p>
              ) : (
                <Table label="Big moves">
                  <TableHead>
                    <tr>
                      <TableHeaderCell>Query</TableHeaderCell>
                      <TableHeaderCell align="right">Before</TableHeaderCell>
                      <TableHeaderCell align="right">Now</TableHeaderCell>
                    </tr>
                  </TableHead>
                  <TableBody>
                    {big.map((m) => (
                      <TableRow key={m.term}>
                        <TableCell className="font-data"><Link href={`/p/${subject}/${store}?country=${country}&term=${encodeURIComponent(m.term)}`} className="hover:underline">{m.term}</Link></TableCell>
                        <TableCell numeric>{m.from ?? "–"}</TableCell>
                        <TableCell numeric className={m.change > 0 ? "text-success" : "text-danger"}>{m.to ?? "out"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </div>
    </>
  );
}
