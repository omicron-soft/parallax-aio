import type { SearchApp } from "@/lib/app-store/search-apps";
import type { Store } from "@/lib/app-store/performance";
import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { AppName } from "@/components/app-store/app-marks";
import { FollowStatus } from "@/components/app-store/follow-status";
import { PerformanceColumns } from "@/components/app-store/positions-columns";
import { ScoreRing } from "@/components/app-store/score";
import { Sparkline } from "@/components/app-store/charts";
import { Estimated } from "@/components/app-store/estimated";
import { countryName } from "@/components/app-store/nav";
import { DAYS_IN_MONTH, roughCount } from "@/lib/estimate/model";
import { ShowMore } from "@/components/ui/show-more";
import { MORE_ROW } from "@/components/ui/show-more-row";

/** Rows shown before "Show all". */
export const FIRST = 30;

export function appCard(subject: string, store: Store, id: string, country: string): string {
  return store === "app-store" ? `/p/${subject}/app-store/app/${id}?country=${country}` : `/p/${subject}/google-play/app/${encodeURIComponent(id)}?country=${country}`;
}

/** Search performance of every app in our searches: visibility and its trend, ranks, moves, traffic. */
export function PerformanceTable({ apps, subject, store, country }: { apps: SearchApp[]; subject: string; store: Store; country: string }) {
  const own = apps.find((a) => a.followed === "own");
  const market = apps.reduce((sum, a) => sum + (a.traffic?.visits ?? 0), 0) * DAYS_IN_MONTH;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat compact label="Apps in our top 10s" value={apps.filter((a) => a.inTop10 > 0).length} sub={`in ${countryName(country)}`} />
        <Stat compact label="Our visibility" value={own ? own.visibility : null} sub={own ? "100 = first for every query" : `Set our app in the project settings`} />
        <Stat compact label="≈ Search traffic a month" value={market ? `≈${roughCount(market)}` : null} sub="All these apps together: the size of our queries. A model." />
        <Stat compact label="Apps with big moves" value={apps.filter((a) => a.bigMoves > 0).length} sub="5 places or more, or in or out of a top 10, since the reading before" />
      </div>
      <Card padded={false}>
        <div className="p-card pb-3">
          <CardHeader
            title={`Search performance · ${countryName(country)}`}
            description="Every app in the top 10 of our queries here, plus ours and the followed, most visible first."
          />
        </div>
        {apps.length === 0 ? (
          <p className="px-card pb-card text-small text-muted-foreground">No readings yet.</p>
        ) : (
          <ShowMore total={apps.length} shown={FIRST}>
          <Table label="Search performance" className="table-fixed">
            <PerformanceColumns />
            <TableHead>
              <tr>
                <TableHeaderCell>App</TableHeaderCell>
                <TableHeaderCell className="text-center" title="100 when first for every query here; the line: the last 30 days, over the queries read on every one of them">Visibility</TableHeaderCell>
                <TableHeaderCell>30 days</TableHeaderCell>
                <TableHeaderCell align="right">Top 10</TableHeaderCell>
                <TableHeaderCell align="right">Top 3</TableHeaderCell>
                <TableHeaderCell align="right">Avg. position</TableHeaderCell>
                <TableHeaderCell align="right">Big moves</TableHeaderCell>
                <TableHeaderCell align="right" title="Estimated search traffic a month">≈ Traffic / mo</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {apps.map((a, i) => (
                <TableRow key={a.id} className={i >= FIRST ? MORE_ROW : undefined}>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <AppName name={a.name} icon={a.icon} href={appCard(subject, store, a.id, country)} strong={a.followed === "own"} />
                      {a.followed && <FollowStatus origin={a.followed} />}
                    </span>
                  </TableCell>
                  <TableCell className="text-center"><ScoreRing value={a.visibility} kind="visibility" /></TableCell>
                  <TableCell>{a.trend.length >= 2 ? <Sparkline values={a.trend} colour="var(--series-3)" /> : <span className="text-caption text-muted-foreground">After two days</span>}</TableCell>
                  <TableCell numeric>{a.inTop10}</TableCell>
                  <TableCell numeric>{a.inTop3}</TableCell>
                  <TableCell numeric>{a.averagePosition?.toFixed(1) ?? "–"}</TableCell>
                  <TableCell numeric>{a.bigMoves || <span className="text-muted-foreground">–</span>}</TableCell>
                  <TableCell numeric>
                    <Estimated
                      value={a.traffic ? a.traffic.visits * DAYS_IN_MONTH : null}
                      title={a.traffic ? `Model: visits from ${a.traffic.queries} of our queries here, ≈${roughCount(a.traffic.installs * DAYS_IN_MONTH)} installs a month.` : "Not in the first 30 of our queries here"}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </ShowMore>
        )}
      </Card>
    </>
  );
}
