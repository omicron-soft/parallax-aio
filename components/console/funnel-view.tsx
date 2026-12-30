import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { ShowMore } from "@/components/ui/show-more";
import { MORE_ROW } from "@/components/ui/show-more-row";
import { ShareRing } from "@/components/app-store/score";
import { countryName, Stars } from "@/components/app-store/nav";
import { Flag } from "@/components/projects/flag";
import { formatDay } from "@/lib/format";
import { breakdown, change, rate, rates, SOURCE_LABEL, STEPS, totals, type ConsoleMetric, type ConsoleRow, type ConsoleStore, type Totals } from "@/lib/console/funnel";
import type { ConsoleReview } from "@/lib/console/queries";
import type { Calibration } from "@/lib/estimate/calibrate";
import { ConfirmAction } from "@/components/ui/confirm-action";

const FIRST = 30;

const LABEL: Record<ConsoleMetric, string> = {
  impressions: "Impressions",
  page_views: "Product page views",
  downloads: "First-time downloads",
  redownloads: "Redownloads",
  installs: "Installs",
  uninstalls: "Uninstalls",
  listing_visitors: "Store listing visitors",
  listing_acquisitions: "Store listing acquisitions",
};

const number = new Intl.NumberFormat("en");

/** The change on the 28 days before, short enough for a tile. */
function changeText(now: number, before: number): string {
  const c = change(now, before);
  if (c === null) return "Nothing earlier to compare";
  return `${c >= 0 ? "+" : "−"}${Math.abs(c).toFixed(0)} % on the 28 days before`;
}

/** The rate ring of a line: App Store downloads per 100 impressions, Google Play acquisitions per 100 visitors. */
function lineRate(store: ConsoleStore, t: Totals): number | null {
  return store === "app-store" ? rate(t.downloads, t.impressions) : rate(t.listing_acquisitions, t.listing_visitors);
}

function BreakdownTable({ store, title, description, lines, keyLabel, renderKey }: {
  store: ConsoleStore;
  title: string;
  description: string;
  lines: { key: string; totals: Totals }[];
  keyLabel: string;
  renderKey: (key: string) => React.ReactNode;
}) {
  const steps = STEPS[store];
  return (
    <Card padded={false}>
      <div className="p-card pb-3">
        <CardHeader title={title} description={description} />
      </div>
      {lines.length === 0 ? (
        <p className="px-card pb-card text-small text-muted-foreground">No figures in these days.</p>
      ) : (
        <ShowMore total={lines.length} shown={FIRST}>
          <Table label={title} className="table-fixed">
            <TableHead>
              <tr>
                <TableHeaderCell>{keyLabel}</TableHeaderCell>
                {steps.map((m) => <TableHeaderCell key={m} align="right">{LABEL[m]}</TableHeaderCell>)}
                <TableHeaderCell className="text-center" title={rates(store, totals([]))[store === "app-store" ? 1 : 0].title}>Conversion</TableHeaderCell>
              </tr>
            </TableHead>
            <TableBody>
              {lines.map((l, i) => (
                <TableRow key={l.key} className={i >= FIRST ? MORE_ROW : undefined}>
                  <TableCell>{renderKey(l.key)}</TableCell>
                  {steps.map((m) => <TableCell key={m} numeric>{l.totals[m] ? number.format(l.totals[m]) : <span className="text-muted-foreground">–</span>}</TableCell>)}
                  <TableCell className="text-center"><ShareRing value={lineRate(store, l.totals)} title="Conversion" /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ShowMore>
      )}
    </Card>
  );
}

function CountryCell({ code }: { code: string }) {
  if (code === "zz") return <span className="text-muted-foreground">Unknown</span>;
  return (
    <span className="inline-flex items-center gap-2" title={countryName(code)}>
      <Flag code={code} size={12} />
      <span className="truncate">{countryName(code)}</span>
    </span>
  );
}


const perDay = (n: number) => (n >= 10 ? number.format(Math.round(n)) : n.toFixed(1));

/** Console vs model in one country, and the search volume that would make them meet. */
function CalibrationCard({ c, subject, action }: { c: Calibration; subject: string; action: (form: FormData) => Promise<void> }) {
  const place = countryName(c.country);
  return (
    <Card>
      <CardHeader
        title={`The estimate against the console · ${place}`}
        description="Downloads from App Store search a day, against the installs the model gives our app over the queries we follow. The model leans low: people also find us by queries we do not follow."
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat compact label="Search downloads a day" value={perDay(c.realPerDay)} sub="App Store Connect, last 28 days with figures" />
        <Stat compact label="≈ Installs a day, model" value={c.estimatedPerDay > 0 ? perDay(c.estimatedPerDay) : null} sub="Our queries at today's positions" />
        <Stat compact label="Console ÷ model" value={c.ratio === null ? null : `×${c.ratio.toFixed(2)}`} sub="1 when the model matches" />
        <Stat compact label="Searches a day at popularity 100" value={number.format(c.current)} sub={c.suggested ? `Suggested ${number.format(c.suggested)}` : (c.reason ?? "")} />
      </div>
      {c.suggested !== null && (
        <div className="mt-3">
          <ConfirmAction
            action={action}
            fields={{ subject, country: c.country }}
            trigger={`Use ${number.format(c.suggested)} for ${place}`}
            triggerClassName="text-link hover:text-link"
            title={`Calibrate the search volume for ${place}?`}
            consequences={[
              { label: "Changes", text: `App Store searches a day at popularity 100 in ${place}, from ${number.format(c.current)} to ${number.format(c.suggested)}.` },
              { label: "Affects", text: `Every estimate for ${place}, in every project and both stores (Google Play is a multiple of it).` },
              { label: "Undo", text: "Settings, Install estimate: set the number back, or reset to the starting values." },
            ]}
            confirmLabel="Use it"
          />
        </div>
      )}
    </Card>
  );
}

/**
 * Our own app's funnel in one store: tiles for the last 28 days with figures in the chosen country,
 * the sources (App Store) and every country in tables, and the newest reviews from the console.
 */
export function FunnelView({ store, country, current, previous, reviews, lastDay, hasApp, subject, calibration, calibrateAction }: {
  store: ConsoleStore;
  country: string;
  current: ConsoleRow[];
  previous: ConsoleRow[];
  reviews: ConsoleReview[];
  lastDay: string | null;
  hasApp: boolean;
  subject: string;
  /** App Store only: the model against the console in this country. */
  calibration?: Calibration | null;
  calibrateAction?: (form: FormData) => Promise<void>;
}) {
  const steps = STEPS[store];
  const inCountry = (r: ConsoleRow) => r.country === country;
  const now = totals(current, inCountry);
  const before = totals(previous, inCountry);
  const empty = !lastDay;
  const why = !hasApp
    ? "Set our app in the project settings."
    : store === "app-store"
      ? "Needs an App Store Connect key and an analytics report request (README, Store consoles); Apple sends the first figures a day or two after the request."
      : "Needs a Play Console service account and the report bucket (README, Store consoles); Google posts figures with a delay of a few days.";
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {steps.map((m) => (
          <Stat key={m} compact label={LABEL[m]} value={empty ? null : number.format(now[m])} sub={empty ? why : changeText(now[m], before[m])} />
        ))}
        {rates(store, now).map((r) => (
          <Stat
            key={r.label}
            compact
            label={r.label}
            value={empty || r.value === null ? null : <ShareRing value={r.value} title={r.label} />}
            sub={r.title}
          />
        ))}
      </div>
      {store === "app-store" && (
        <BreakdownTable
          store={store}
          title={`Where people found us · ${countryName(country)}`}
          description="Apple's source types, last 28 days with figures. Search is where our keywords work."
          lines={breakdown(current.filter(inCountry), "source", steps)}
          keyLabel="Source"
          renderKey={(k) => SOURCE_LABEL[k] ?? k}
        />
      )}
      <BreakdownTable
        store={store}
        title="Every country"
        description="All countries the console reports, not only the project's; last 28 days with figures, biggest first."
        lines={breakdown(current, "country", steps)}
        keyLabel="Country"
        renderKey={(k) => <CountryCell code={k} />}
      />
      {calibration && calibrateAction && <CalibrationCard c={calibration} subject={subject} action={calibrateAction} />}
      <Card>
        <CardHeader title="Newest reviews" description={store === "app-store" ? "From App Store Connect, every territory." : "From the Play Console: reviews with text, as Google keeps them a week in its API."} />
        {reviews.length === 0 ? (
          <p className="text-small text-muted-foreground">No reviews from the console yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {reviews.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 py-3">
                <span className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                  <Stars rating={r.rating} />
                  <span>{formatDay(r.publishedAt, { year: true })}</span>
                  {r.country && r.country !== "zz" && <span>{countryName(r.country)}</span>}
                  {r.language && <span>{r.language}</span>}
                  {r.version && <span>v{r.version}</span>}
                </span>
                {r.title && <p className="text-small font-medium text-text-strong">{r.title}</p>}
                {r.body && <p className="text-small whitespace-pre-line">{r.body}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
