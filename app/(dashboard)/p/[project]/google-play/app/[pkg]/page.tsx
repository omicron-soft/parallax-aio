import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { parsePackage, playReady } from "@/lib/google-play";
import { keptIcon, playCard, playLive, type PlayCard } from "@/lib/google-play-card";
import { LineChart } from "@/components/app-store/charts";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { Banner } from "@/components/ui/banner";
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { AppArtwork, CountryLinks, countryName } from "@/components/app-store/nav";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { stopConsequences } from "@/lib/app-store/stop-consequences";
import { refollowPlayAction, unfollowPlayAction } from "@/app/(dashboard)/p/actions";
import { ExternalLinkIcon } from "@/components/icons";
import { formatDay } from "@/lib/format";
import { DAYS_IN_MONTH, roughCount } from "@/lib/estimate/model";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { appTrafficByTerm, sumTraffic } from "@/lib/estimate/serp";
import { appStoreSummary, pairOf, suggestAppStore } from "@/lib/app-pairs";
import { PairPanel, StoreSwitch } from "@/components/app-pairs/pair-panel";
import { AppPerformance } from "@/components/app-store/app-performance";

type Props = { params: Promise<{ project: string; pkg: string }>; searchParams: Promise<{ country?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await getProject(db, (await params).project);
  return { title: project ? `Google Play app · ${project.name}` : "Google Play app" };
}

const BUTTON = "inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-surface-panel px-3 text-small font-medium text-text-strong hover:bg-surface-hover";

/** One Google Play app in one country: what the collector kept, or its public page read live. */
export default async function PlayAppPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { project: id, pkg: raw } = await params;
  const project = await getProject(db, id);
  if (!project) redirect("/projects");
  const pkg = parsePackage(decodeURIComponent(raw));
  if (!pkg || !project.googlePlay || !(await playReady(db))) redirect(`/p/${id}/google-play`);
  const query = await searchParams;
  const country = project.countries.includes(query.country ?? "") ? query.country! : project.countries[0];
  const stored = await playCard(db, id, country, pkg);
  // Nothing kept here yet: read the public page now and keep nothing.
  let card: PlayCard = stored;
  let source: "collected" | "live" | "missing" | "unreachable" = "collected";
  if (!stored.snapshot) {
    try {
      const live = await playLive(pkg, country);
      if (live) {
        card = { ...stored, snapshot: live, history: [], updates: live.updatedAt ? [{ updatedAt: live.updatedAt, version: live.version, notes: live.recentChanges }] : [] };
        source = "live";
      } else source = "missing";
    } catch {
      source = "unreachable";
    }
  }
  const snap = card.snapshot;
  const icon = snap?.iconUrl ?? (await keptIcon(db, pkg));
  const estimateSettings = await getEstimateSettings(db);
  const traffic = sumTraffic(await appTrafficByTerm(db, id, country, "google-play", pkg, estimateSettings));
  // The same app in the App Store, when paired; suggestions otherwise.
  const pair = await pairOf(db, id, { playPackage: pkg });
  const [pairOther, pairTraffic, pairSuggestions] = pair
    ? [await appStoreSummary(db, pair.appStoreId, country), sumTraffic(await appTrafficByTerm(db, id, country, "app-store", pair.appStoreId, estimateSettings)), []]
    : [null, null, snap ? await suggestAppStore(db, { name: snap.name, developer: snap.developer }) : []];
  const back = `/p/${id}/google-play?country=${country}`;
  const storeUrl = snap?.url ?? `https://play.google.com/store/apps/details?${new URLSearchParams({ id: pkg, gl: country.toUpperCase() })}`;
  const first = card.history.find((h) => h.ratings !== null);
  const last = card.history.at(-1);
  const gained = first && last && first !== last && first.ratings !== null && last.ratings !== null ? last.ratings - first.ratings : null;
  const canFollow = stored.followed?.origin !== "own" && source !== "missing";

  return (
    <Page
      toolbar={
        <div className="flex flex-wrap items-center gap-3">
          <Link href={back} className="text-small text-muted-foreground hover:text-text-strong">← Google Play</Link>
          <CountryLinks countries={project.countries} country={country} href={(c) => `/p/${id}/google-play/app/${encodeURIComponent(pkg)}?country=${c}`} />
        </div>
      }
      header={{
        breadcrumb: <Link href={back} className="hover:underline">Google Play · {countryName(country)}</Link>,
        title: (
          <span className="flex items-center gap-3">
            <AppArtwork src={icon} size={40} />
            <span>{snap?.name ?? pkg}</span>
          </span>
        ),
        description: snap?.developer ?? (source === "missing" ? `Google Play has no such app in ${countryName(country)}.` : pkg),
        slot: { kind: "as-of", date: snap?.observedOn ?? null },
        children: pair ? <StoreSwitch subject={id} side="google-play" pair={pair} country={country} /> : undefined,
        actions: (
          <>
            <a href={storeUrl} target="_blank" rel="noreferrer" className={BUTTON}>
              Google Play <ExternalLinkIcon />
            </a>
            {canFollow && stored.followed?.active && (
              <ConfirmAction
                action={unfollowPlayAction}
                fields={{ subject: id, country, package: pkg }}
                trigger="Stop following here"
                triggerClassName={`${BUTTON} hover:text-danger`}
                title={`Stop following ${snap?.name ?? pkg} in ${countryName(country)}?`}
                confirmLabel="Stop following"
                consequences={stopConsequences(countryName(country), "Stopped in", "on Competitors in Google Play", "play")}
              />
            )}
            {canFollow && !stored.followed?.active && (
              <form action={refollowPlayAction}>
                <input type="hidden" name="subject" value={id} />
                <input type="hidden" name="country" value={country} />
                <input type="hidden" name="package" value={pkg} />
                <button type="submit" className={BUTTON}>Follow here</button>
              </form>
            )}
          </>
        ),
      }}
    >
      {source === "live" && (
        <Banner>
          {stored.followed?.active
            ? "Just followed: read from Google Play now. The collector keeps it from its next daily reading: ratings over time and every update."
            : `Not followed in ${countryName(country)}: read from Google Play just now, nothing is kept. Follow it to keep ratings over time and every update.`}
        </Banner>
      )}
      {source === "missing" && <Banner tone="warning">Google Play shows no app with this package in {countryName(country)}.</Banner>}
      {source === "unreachable" && <Banner tone="warning">Nothing kept here yet, and Google Play did not answer. Try again in a minute.</Banner>}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Rating" value={snap?.score?.toFixed(2) ?? null} sub={snap?.ratings ? `${snap.ratings.toLocaleString("en")} ratings worldwide` : "Too few ratings here"} />
        <Stat label="Installs" value={snap?.installs ?? null} sub={gained !== null ? `+${gained.toLocaleString("en")} ratings since ${formatDay(first!.day)}` : "Google Play shows a bracket"} />
        <Stat label="Version" value={snap?.version ?? null} sub={snap?.updatedAt ? `updated ${formatDay(snap.updatedAt)}` : undefined} />
        <Stat
          label="≈ Search traffic a month"
          value={traffic.queries ? `≈${roughCount(traffic.visits * DAYS_IN_MONTH)}` : null}
          sub={traffic.queries ? `visits from ${traffic.queries} of our queries here; ≈${roughCount(traffic.installs * DAYS_IN_MONTH)} installs. A model.` : "Not in the first 30 of our queries here"}
        />
      </div>

      {(pair || source !== "missing") && (
        <PairPanel
          subject={id}
          side="google-play"
          self={pkg}
          country={country}
          pair={pair}
          other={pairOther}
          otherTraffic={pairTraffic}
          selfTraffic={traffic}
          suggestions={pairSuggestions}
        />
      )}

      <AppPerformance subject={id} store="google-play" appId={pkg} country={country} countries={project.countries} />

      {card.history.filter((h) => h.ratings !== null).length >= 2 && (
        <Card>
          <CardHeader title="Ratings over time" description="All ratings ever given, worldwide, from the daily snapshots. Their rise is the closest public sign of growth." />
          <LineChart
            labels={card.history.map((h) => h.day)}
            format={(d) => formatDay(d)}
            unit="ratings"
            legendTotals={false}
            series={[{ name: snap?.name ?? pkg, colour: "var(--series-1)", values: card.history.map((h) => h.ratings) }]}
          />
        </Card>
      )}

      {snap && snap.screenshots.length > 0 && (
        <Card>
          <CardHeader title="Screenshots" description="As Google Play shows them now." />
          <div className="flex gap-3 overflow-x-auto pb-1">
            {snap.screenshots.slice(0, 12).map((src) => (
              // eslint-disable-next-line @next/next/no-img-element -- remote Google Play screenshots
              <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-80 w-auto shrink-0 rounded-lg border border-border" />
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="Updates" description="Every update seen, with what the developer wrote under What's new. Newest first." />
          {card.updates.length === 0 ? (
            <p className="text-small text-muted-foreground">Nothing yet.</p>
          ) : (
            <ol className="flex flex-col divide-y divide-border-soft">
              {card.updates.map((u) => (
                <li key={new Date(u.updatedAt).toISOString()} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
                  <p className="mono-label text-meta text-muted-foreground">{formatDay(u.updatedAt, { year: true })}</p>
                  {u.version && <p className="text-small font-medium text-text-strong">Version <span className="font-data">{u.version}</span></p>}
                  {u.notes && <p className="text-small whitespace-pre-line text-text">{u.notes}</p>}
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card padded={false} className="self-start">
          <div className="p-card pb-3">
            <CardHeader title="Where it ranks" description="Its position in our Google Play queries here, latest reading (first 30 apps)." />
          </div>
          {card.positions.length === 0 ? (
            <p className="px-card pb-card text-small text-muted-foreground">Not in the first 30 of our queries here.</p>
          ) : (
            <Table label="Google Play positions">
              <TableHead>
                <tr>
                  <TableHeaderCell>Query</TableHeaderCell>
                  <TableHeaderCell align="right">Position</TableHeaderCell>
                </tr>
              </TableHead>
              <TableBody>
                {card.positions.map((p) => (
                  <TableRow key={p.term}>
                    <TableCell className="font-data">{p.term}</TableCell>
                    <TableCell numeric>{p.position} <span className="text-muted-foreground">of {p.results >= 30 ? "30+" : p.results}</span></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </Page>
  );
}
