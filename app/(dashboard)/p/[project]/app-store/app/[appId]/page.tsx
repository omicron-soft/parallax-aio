import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { subjectInfo } from "@/lib/app-store/queries";
import { appDetail, competitorsReady, monthlyReviews, parseAppId, releases, type AppDetail } from "@/lib/app-store/competitors";
import { lookupLive, reviewsLive, soldIn } from "@/lib/app-store/live";
import { Banner } from "@/components/ui/banner";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { stopConsequences } from "@/lib/app-store/stop-consequences";
import { DAYS_IN_MONTH, roughCount } from "@/lib/estimate/model";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { appTrafficByTerm, sumTraffic } from "@/lib/estimate/serp";
import { pairOf, playSummary, suggestPlay } from "@/lib/app-pairs";
import { PairPanel, StoreSwitch } from "@/components/app-pairs/pair-panel";
import { AppPerformance } from "@/components/app-store/app-performance";
import { LineChart, StackedMonthlyBars } from "@/components/app-store/charts";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { AppArtwork, CountryLinks, LinkSegments, Stars, countryName } from "@/components/app-store/nav";
import { rewatchAppAction, unwatchAppAction } from "@/app/(dashboard)/p/actions";
import { ExternalLinkIcon } from "@/components/icons";
import { formatDay } from "@/lib/format";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ project: string; appId: string }>; searchParams: Promise<{ country?: string; stars?: string; page?: string }> };

const PAGE_SIZE = 20;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  return { title: info ? `Competitor · ${info.name}` : "Competitor" };
}

export default async function CompetitorPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { project: subject, appId: rawId } = await params;
  const appId = parseAppId(rawId);
  const info = await subjectInfo(db, subject);
  if (!info) redirect("/projects");
  if (!appId || !(await competitorsReady(db))) redirect(`/p/${subject}/app-store/competitors`);
  const query = await searchParams;
  const country = info.countries.includes(query.country ?? "") ? query.country! : info.countries[0];
  const stars = ["1", "2", "3", "4", "5"].includes(query.stars ?? "") ? Number(query.stars) : undefined;
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const [stored, monthly] = await Promise.all([
    appDetail(db, subject, country, appId, { stars, page, pageSize: PAGE_SIZE }),
    monthlyReviews(db, subject, country, [appId]),
  ]);
  const series = monthly.apps[0];
  const shipped = series ? await releases(db, country, appId, `${monthly.months[0]}-01`) : [];
  // Nothing collected here yet: read the store live and keep nothing.
  let detail: AppDetail = stored;
  let source: "collected" | "live" | "not-sold" | "unreachable" = "collected";
  let soldElsewhere: string[] = [];
  if (!stored.snapshot) {
    try {
      const app = await lookupLive(appId, country);
      if (app) {
        const all = await reviewsLive(appId, country).catch(() => []);
        const byRating: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        for (const r of all) byRating[r.rating]++;
        const picked = stars ? all.filter((r) => r.rating === stars) : all;
        detail = {
          ...stored,
          snapshot: app,
          timeline: app.version ? [{ kind: "version", at: app.versionDate ?? new Date(), version: app.version, notes: app.releaseNotes }] : [],
          reviewStats: { total: all.length, byRating, average: all.length ? all.reduce((s, r) => s + r.rating, 0) / all.length : null },
          reviews: picked.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
        };
        source = "live";
      } else {
        source = "not-sold";
        soldElsewhere = await soldIn(appId, info.countries.filter((c) => c !== country));
      }
    } catch {
      source = "unreachable";
    }
  }
  const shown = stars ? detail.reviewStats.byRating[stars] : detail.reviewStats.total;
  // Search traffic from our queries in this country: the model on its latest positions.
  const estimateSettings = await getEstimateSettings(db);
  const traffic = sumTraffic(await appTrafficByTerm(db, subject, country, "app-store", appId, estimateSettings));
  // The same app in Google Play, when paired; suggestions otherwise.
  const pair = await pairOf(db, subject, { appStoreId: appId });
  const [pairOther, pairTraffic, pairSuggestions] = pair
    ? [await playSummary(db, pair.playPackage, country), sumTraffic(await appTrafficByTerm(db, subject, country, "google-play", pair.playPackage, estimateSettings)), []]
    : [null, null, detail.snapshot ? await suggestPlay(db, { name: detail.snapshot.name, developer: detail.snapshot.seller }) : []];
  const pages = Math.max(1, Math.ceil(shown / PAGE_SIZE));
  const snap = detail.snapshot;
  const back = `/p/${subject}/app-store/competitors?country=${country}`;
  const self = (extra: Record<string, string>) => `/p/${subject}/app-store/app/${appId}?${new URLSearchParams({ country, ...extra })}#reviews`;
  const filter: Record<string, string> = stars ? { stars: String(stars) } : {};
  const first = detail.ratingHistory.find((h) => h.ratingCount !== null);
  const last = detail.ratingHistory.at(-1);
  const gained = first && last && first !== last && first.ratingCount !== null && last.ratingCount !== null ? last.ratingCount - first.ratingCount : null;

  return (
    <Page
      toolbar={
        <div className="flex flex-wrap items-center gap-3">
          <Link href={back} className="text-small text-muted-foreground hover:text-text-strong">← Competitors</Link>
          <CountryLinks countries={info.countries} country={country} href={(c) => `/p/${subject}/app-store/app/${appId}?country=${c}`} />
        </div>
      }
      header={{
        breadcrumb: <Link href={back} className="hover:underline">Competitors · {countryName(country)}</Link>,
        title: (
          <span className="flex items-center gap-3">
            <AppArtwork src={snap?.iconUrl ?? null} size={40} />
            <span>{snap?.name ?? `App ${appId}`}</span>
          </span>
        ),
        description: snap?.seller ?? (source === "not-sold" ? `Not sold in the ${countryName(country)} App Store.` : "Not collected yet."),
        slot: { kind: "as-of", date: snap?.observedOn ?? null },
        children: pair ? <StoreSwitch subject={subject} side="app-store" pair={pair} country={country} /> : undefined,
        actions: (
          <>
            {snap?.url && (
              <a href={snap.url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-surface-panel px-3 text-small font-medium text-text-strong hover:bg-surface-hover">
                App Store <ExternalLinkIcon />
              </a>
            )}
            {detail.watched?.origin !== "own" && source !== "not-sold" && detail.watched?.active && (
              <ConfirmAction
                action={unwatchAppAction}
                fields={{ subject, country, appId }}
                trigger="Stop following here"
                triggerClassName="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-panel px-3 font-medium text-text-strong hover:bg-surface-hover hover:text-danger"
                title={`Stop following ${snap?.name ?? `app ${appId}`} in ${countryName(country)}?`}
                confirmLabel="Stop following"
                consequences={stopConsequences(countryName(country), "Stopped in", "on the Competitors page")}
              />
            )}
            {detail.watched?.origin !== "own" && source !== "not-sold" && !detail.watched?.active && (
              <form action={rewatchAppAction}>
                <input type="hidden" name="subject" value={subject} />
                <input type="hidden" name="country" value={country} />
                <input type="hidden" name="appId" value={appId} />
                <button type="submit" className="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-panel px-3 text-small font-medium text-text-strong hover:bg-surface-hover">
                  Follow here
                </button>
              </form>
            )}
          </>
        ),
      }}
    >
      {source === "live" && (
        <Banner>
          {detail.watched?.active
            ? "Just followed: read from the App Store now. The collector keeps it from its next run, within 10 minutes: ratings history, versions and up to 500 reviews."
            : `Not followed in ${countryName(country)}: read from the App Store just now, nothing is kept. Follow it to collect it every day: ratings history, versions and up to 500 reviews.`}
        </Banner>
      )}
      {source === "not-sold" && (
        <Banner tone="warning">
          The {countryName(country)} App Store does not sell this app.{" "}
          {soldElsewhere.length > 0 ? (
            <>
              It is sold in{" "}
              {soldElsewhere.map((c, i) => (
                <span key={c}>
                  {i > 0 && ", "}
                  <Link href={`/p/${subject}/app-store/app/${appId}?country=${c}`} className="text-link">{countryName(c)}</Link>
                </span>
              ))}
              .
            </>
          ) : (
            "No other country of this project sells it either."
          )}
        </Banner>
      )}
      {source === "unreachable" && <Banner tone="warning">Nothing collected here yet, and the App Store did not answer. Try again in a minute.</Banner>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Rating" value={snap?.rating?.toFixed(2) ?? null} sub={snap?.ratingCount ? `${snap.ratingCount.toLocaleString("en")} ratings` : undefined} />
        <Stat label="New ratings since we started" value={gained} sub={first ? `since ${formatDay(first.day)}` : "After the second daily snapshot"} />
        <Stat label="Version" value={snap?.version ?? null} sub={snap?.versionDate ? `released ${formatDay(snap.versionDate)}` : undefined} />
        <Stat
          label="≈ Search traffic a month"
          value={traffic.queries ? `≈${roughCount(traffic.visits * DAYS_IN_MONTH)}` : null}
          sub={traffic.queries ? `visits from ${traffic.queries} of our queries here; ≈${roughCount(traffic.installs * DAYS_IN_MONTH)} installs. A model.` : "Not in the first 30 of our queries here"}
        />
      </div>

      {(pair || source !== "not-sold") && (
        <PairPanel
          subject={subject}
          side="app-store"
          self={appId}
          country={country}
          pair={pair}
          other={pairOther}
          otherTraffic={pairTraffic}
          selfTraffic={traffic}
          suggestions={pairSuggestions}
        />
      )}

      <AppPerformance subject={subject} store="app-store" appId={appId} country={country} countries={info.countries} />

      {series && (
        <Card>
          <CardHeader
            title="Reviews per month"
            description="Coloured by stars. Dashed: months older than the 500 reviews the store still serves. Dots: months with a new version."
          />
          <StackedMonthlyBars
            labels={monthly.months}
            stars={series.stars}
            releases={shipped.map((r) => ({ month: new Date(r.at).toISOString().slice(0, 7), version: r.version }))}
          />
        </Card>
      )}

      {detail.ratingHistory.filter((h) => h.ratingCount !== null).length >= 2 && (
        <Card>
          <CardHeader title="Ratings in this store" description="All ratings ever given, from the daily snapshots. Its rise is the closest public sign of growth." />
          <LineChart
            labels={detail.ratingHistory.map((h) => h.day)}
            format={(d) => formatDay(d)}
            unit="ratings"
            legendTotals={false}
            series={[{ name: snap?.name ?? appId, colour: "var(--series-1)", values: detail.ratingHistory.map((h) => h.ratingCount) }]}
          />
        </Card>
      )}

      {snap && snap.screenshots.length > 0 && (
        <Card>
          <CardHeader title="Screenshots" description="As the store shows them now. A change appears in the history below." />
          <div className="flex gap-3 overflow-x-auto pb-1">
            {snap.screenshots.slice(0, 12).map((src) => (
              // eslint-disable-next-line @next/next/no-img-element -- remote App Store screenshots
              <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-80 w-auto shrink-0 rounded-lg border border-border" />
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="History" description="Versions with their release notes, screenshot and listing changes. Newest first." />
          {detail.timeline.length === 0 ? (
            <p className="text-small text-muted-foreground">Nothing yet.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-border-soft">
              {detail.timeline.map((item, i) => (
                <li key={i} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                  <p className="mono-label text-meta text-muted-foreground">{formatDay(item.at, { year: true })}</p>
                  {item.kind === "version" && (
                    <>
                      <p className="text-small font-medium text-text-strong">Version <span className="font-data">{item.version}</span></p>
                      {item.notes && <p className="text-small whitespace-pre-line text-text">{item.notes}</p>}
                    </>
                  )}
                  {item.kind === "screenshots" && (
                    <p className="text-small text-text-strong">New screenshots ({item.before} → {item.after})</p>
                  )}
                  {item.kind === "listing" && <p className="text-small text-text-strong">{item.changes.join(" · ")}</p>}
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card padded={false} className="self-start">
          <div className="p-card pb-3">
            <CardHeader title="Where it ranks" description="Its position in our queries, latest reading." />
          </div>
          {detail.positions.length === 0 ? (
            <p className="px-card pb-card text-small text-muted-foreground">Not in the results of our queries here.</p>
          ) : (
            <Table label="Positions">
              <TableHead>
                <tr>
                  <TableHeaderCell>Query</TableHeaderCell>
                  <TableHeaderCell align="right">Position</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {detail.positions.map((p) => (
                  <TableRow key={p.term}>
                    <TableCell className="font-data">
                      <Link href={`/p/${subject}/app-store?country=${country}&term=${encodeURIComponent(p.term)}`} className="hover:underline">{p.term}</Link>
                    </TableCell>
                    <TableCell numeric>{p.position} <span className="text-muted-foreground">of {p.results}</span></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      <Card id="reviews" className="scroll-mt-6">
        <CardHeader
          title="Reviews"
          description={`Newest first, from the ${countryName(country)} store. Reviewers' names are not kept. ${
            source === "live" ? "The newest the store serves, read just now." : "Up to the 500 most recent, from the store feed."
          }`}
          meta={
            detail.reviewStats.total
              ? `${detail.reviewStats.total} ${source === "live" ? "read" : "collected"}${detail.reviewStats.average ? `, average ${detail.reviewStats.average.toFixed(1)} stars` : ""} · page ${Math.min(page, pages)} of ${pages}`
              : undefined
          }
        />
        <LinkSegments
          label="Stars"
          items={[
            { href: self({}), label: `All ${detail.reviewStats.total}`, current: !stars },
            ...[5, 4, 3, 2, 1].map((n) => ({ href: self({ stars: String(n) }), label: `${n} stars · ${detail.reviewStats.byRating[n]}`, current: stars === n })),
          ]}
        />
        {detail.reviews.length === 0 ? (
          <p className="text-small text-muted-foreground">No reviews collected{stars ? " with this rating" : " yet"}.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-soft">
            {detail.reviews.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Stars rating={r.rating} />
                  {r.title && <p className="text-small font-medium text-text-strong">{r.title}</p>}
                  <p className={cn("font-data text-caption text-muted-foreground")}>
                    {formatDay(r.publishedAt, { year: true })}
                    {r.version ? ` · ${r.version}` : ""}
                  </p>
                </div>
                {r.body && <p className="text-small whitespace-pre-line text-text">{r.body}</p>}
              </li>
            ))}
          </ul>
        )}
        {pages > 1 && (
          <nav aria-label="Review pages" className="flex items-center justify-between gap-3 border-t border-border-soft pt-3 text-small">
            {page > 1 ? (
              <Link href={self({ ...filter, page: String(page - 1) })} className="text-link">← Newer</Link>
            ) : (
              <span />
            )}
            <span className="font-data text-muted-foreground">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, shown)} of {shown}
            </span>
            {page < pages ? (
              <Link href={self({ ...filter, page: String(page + 1) })} className="text-link">Older →</Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </Card>
    </Page>
  );
}
