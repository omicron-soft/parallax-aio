import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { listProjects, projectsReady } from "@/lib/projects";
import { Page } from "@/components/ui/page";
import { Card } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { EmptyState } from "@/components/ui/empty-state";
import { CountryCode } from "@/components/projects/flag";
import { ChevronRightIcon } from "@/components/icons";
import { formatDay } from "@/lib/format";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const ready = await projectsReady(db);
  const projects = ready ? await listProjects(db) : [];
  return (
    <Page
      header={{
        title: "Projects",
        description: "Each project has its channels: websites, apps in the stores, or both.",
        slot: { kind: "as-of", date: projects.map((p) => p.lastObservedAt).filter(Boolean).sort().at(-1) ?? null },
        actions: ready ? (
          <Link href="/projects/new" className="inline-flex h-9 items-center rounded-md border border-transparent bg-button-primary px-4 text-body font-medium text-primary-foreground hover:bg-button-primary-hover">
            New project
          </Link>
        ) : undefined,
      }}
    >
      {!ready ? (
        <EmptyState illustration="empty-gsc-wait" title="The collector has not run yet" description="Projects live in the collector's tables. Run it once (collectors/app-store), then come back." />
      ) : projects.length === 0 ? (
        <EmptyState illustration="empty-sites" title="No projects yet" description="Create one for a product: its websites, its apps, or both." />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} href={`/p/${p.id}`} className="group">
              <Card className="transition-colors group-hover:bg-surface-hover">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-2">
                    <p className="text-section font-semibold text-text-strong">{p.name}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {p.web && <Pill tone="neutral">Web · {p.siteIds.length} sites</Pill>}
                      {p.mobile && p.appStore && <Pill tone="neutral">App Store</Pill>}
                      {p.mobile && p.googlePlay && <Pill tone="neutral">Google Play</Pill>}
                    </div>
                    {p.mobile && (
                      <p className="flex flex-wrap gap-x-3 gap-y-1 text-small text-muted-foreground">
                        {p.countries.map((c) => <CountryCode key={c} code={c} />)}
                      </p>
                    )}
                    <p className="text-caption text-muted-foreground">
                      {p.queries} queries{p.lastObservedAt ? ` · collected ${formatDay(p.lastObservedAt)}` : ""}
                    </p>
                  </div>
                  <ChevronRightIcon className="text-muted-foreground" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </Page>
  );
}
