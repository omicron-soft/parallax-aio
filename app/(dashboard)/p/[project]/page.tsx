import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProject } from "@/lib/projects";
import { competitorsReady, recentUpdates, watchList } from "@/lib/app-store/competitors";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { CountryCode } from "@/components/projects/flag";
import { formatDay } from "@/lib/format";
import { changeFeed, reviewPulse } from "@/lib/app-store/changes";
import { ChangeFeed } from "@/components/projects/change-feed";
import { Sparkline } from "@/components/app-store/charts";

type Props = { params: Promise<{ project: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await getProject(db, (await params).project);
  return { title: project?.name ?? "Project" };
}

/** A project's home: its channels at a glance. */
export default async function ProjectPage({ params }: Props) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");
  const project = await getProject(db, (await params).project);
  if (!project) redirect("/projects");

  const sites = project.web
    ? await db.site.findMany({ where: { userId, id: { in: project.siteIds } }, select: { id: true, domain: true, gscProperty: true }, orderBy: { domain: "asc" } })
    : [];
  const first = project.countries[0];
  const showStore = project.mobile && project.appStore && first && (await competitorsReady(db));
  const [followed, updates] = showStore ? await Promise.all([watchList(db, project.id, first), recentUpdates(db, project.id, first)]) : [[], []];
  const [changes, pulse] = project.mobile ? await Promise.all([changeFeed(db, project.id, { days: 14 }), reviewPulse(db, project.id)]) : [[], null];
  const count = (kinds: string[]) => changes.filter((c) => kinds.includes(c.kind)).length;
  const trend = (now: number, before: number) =>
    now === before ? "as many as the week before" : `${Math.abs(now - before)} ${now > before ? "more" : "fewer"} than the week before`;

  return (
    <Page
      header={{
        title: project.name,
        description: [project.web && "Web", project.mobile && "Mobile"].filter(Boolean).join(" and ") || "No channel switched on",
        slot: { kind: "as-of", date: project.lastObservedAt },
        actions: (
          <Link href={`/p/${project.id}/settings`} className="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-panel px-3 text-small font-medium text-text-strong hover:bg-surface-hover">
            Settings
          </Link>
        ),
      }}
    >
      {project.mobile && (
        <section className="flex flex-col gap-3">
          <h2 className="text-section font-semibold text-text-strong">What changed, last 14 days</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="New versions" value={count(["version", "play-update"])} sub="App Store and Google Play, competitors" />
            <Stat label="Top-10 moves" value={count(["entered", "left"])} sub="apps in or out of a top 10 of our queries" />
            <Stat label="Listing changes" value={count(["listing", "screenshots"])} sub="names, prices, descriptions, screenshots" />
            <Stat
              label="Competitor reviews, 7 days"
              value={pulse ? pulse.reviews7 : null}
              sub={
                pulse ? (
                  <span className="flex items-center gap-2">
                    <Sparkline values={pulse.reviewsDaily} />
                    {[pulse.rating7 !== null ? `${pulse.rating7.toFixed(1)} stars on average` : null, trend(pulse.reviews7, pulse.reviewsPrev7)].filter(Boolean).join(", ")}
                  </span>
                ) : undefined
              }
            />
          </div>
          <Card>
            <ChangeFeed project={project.id} changes={changes} />
          </Card>
        </section>
      )}

      {project.mobile && (
        <section className="flex flex-col gap-3">
          <h2 className="text-section font-semibold text-text-strong">Mobile</h2>
          {project.appStore && (
            <Card>
              <CardHeader
                title={<Link href={`/p/${project.id}/app-store`} className="hover:underline">App Store</Link>}
                description={<span className="flex flex-wrap gap-x-3 gap-y-1">{project.countries.map((c) => <CountryCode key={c} code={c} />)}</span>}
              />
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Queries followed" value={project.queries} />
                <Stat label={`Competitors in ${first?.toUpperCase() ?? "–"}`} value={showStore ? followed.length : null} />
                <Stat label="New versions, 30 days" value={showStore ? updates.length : null} sub={first?.toUpperCase()} />
                <Stat label="Our app" value={project.appStoreId ? "Set" : null} sub={project.appStoreId ? `id${project.appStoreId}` : "Not in the store yet"} />
              </div>
              {updates.length > 0 && (
                <p className="text-small text-muted-foreground">
                  Latest:{" "}
                  <Link href={`/p/${project.id}/app-store/app/${updates[0].appId}?country=${first}`} className="text-text-strong hover:underline">{updates[0].name}</Link>{" "}
                  {updates[0].version}
                  {updates[0].releasedAt ? `, ${formatDay(updates[0].releasedAt)}` : ""}.{" "}
                  <Link href={`/p/${project.id}/app-store/competitors?country=${first}`} className="text-link">All competitors</Link>
                </p>
              )}
            </Card>
          )}
          {project.googlePlay && (
            <Card>
              <CardHeader
                title={<Link href={`/p/${project.id}/google-play`} className="hover:underline">Google Play</Link>}
                description={project.playPackage ? `Our app: ${project.playPackage}. Competitors are followed by link.` : "Competitors are followed by link; set our app's package in the settings."}
              />
            </Card>
          )}
        </section>
      )}

      {project.web && (
        <section className="flex flex-col gap-3">
          <h2 className="text-section font-semibold text-text-strong">Web</h2>
          {sites.length === 0 ? (
            <Card variant="dashed">
              <p className="text-small text-muted-foreground">
                No site linked. <Link href={`/p/${project.id}/settings`} className="text-link">Choose its sites in the settings</Link>.
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {sites.map((s) => (
                <Link key={s.id} href={`/sites/${s.id}`} className="group">
                  <Card className="transition-colors group-hover:bg-surface-hover">
                    <p className="font-data text-section text-text-strong">{s.domain}</p>
                    <p className="text-small text-muted-foreground">{s.gscProperty ? "Search Console, crawl, Core Web Vitals" : "Not linked to Search Console"}</p>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}
    </Page>
  );
}
