import Link from "next/link";
import type { Change } from "@/lib/app-store/changes";
import { Pill, type PillTone } from "@/components/ui/pill";
import { AppArtwork } from "@/components/app-store/nav";
import { CountryCode } from "@/components/projects/flag";
import { formatDay } from "@/lib/format";

const KIND: Record<Change["kind"], { label: string; tone: PillTone }> = {
  version: { label: "App Store version", tone: "brand" },
  "play-update": { label: "Google Play update", tone: "brand" },
  listing: { label: "Listing", tone: "warning" },
  screenshots: { label: "Screenshots", tone: "warning" },
  entered: { label: "Entered top 10", tone: "success" },
  left: { label: "Left top 10", tone: "danger" },
};

/** Changes newest first, grouped by day. */
export function ChangeFeed({ project, changes }: { project: string; changes: Change[] }) {
  if (!changes.length) return <p className="text-small text-muted-foreground">Nothing changed in this period.</p>;
  const days = new Map<string, Change[]>();
  for (const c of changes) {
    const d = new Date(c.at).toISOString().slice(0, 10);
    days.set(d, [...(days.get(d) ?? []), c]);
  }
  return (
    <div className="flex flex-col gap-4">
      {[...days.entries()].map(([day, list]) => (
        <section key={day} className="flex flex-col gap-1">
          <p className="mono-label text-meta text-muted-foreground">{formatDay(day, { year: true })}</p>
          <ul className="flex flex-col divide-y divide-border-soft">
            {list.map((c, i) => (
              <li key={`${c.kind}-${c.app}-${c.title}-${i}`} className="flex gap-3 py-2.5">
                <AppArtwork src={c.iconUrl} size={28} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small">
                    <Pill tone={KIND[c.kind].tone}>{KIND[c.kind].label}</Pill>
                    {c.appId && c.kind !== "play-update" ? (
                      <Link href={`/p/${project}/app-store/app/${c.appId}?country=${c.country}`} className="font-medium text-text-strong hover:underline">{c.app}</Link>
                    ) : (
                      <span className="font-medium text-text-strong">{c.app}</span>
                    )}
                    <span className={c.kind === "entered" || c.kind === "left" ? "font-data text-text" : "font-data text-muted-foreground"}>{c.title}</span>
                    {c.detail && (c.kind === "entered" || c.kind === "left" || c.kind === "listing" || c.kind === "screenshots") && (
                      <span className="text-muted-foreground">{c.detail}</span>
                    )}
                    <CountryCode code={c.country} />
                  </p>
                  {c.detail && (c.kind === "version" || c.kind === "play-update") && (
                    <p className="line-clamp-2 text-small whitespace-pre-line text-text">{c.detail}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
