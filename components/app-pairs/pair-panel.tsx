import type { Pair, SideSummary, Suggestion } from "@/lib/app-pairs";
import type { Traffic } from "@/lib/estimate/model";
import { DAYS_IN_MONTH, roughCount } from "@/lib/estimate/model";
import { Card, CardHeader } from "@/components/ui/card";
import { AppName } from "@/components/app-store/app-marks";
import { LinkSegments } from "@/components/app-store/nav";
import { PairForm } from "./pair-form";
import { unlinkPairAction } from "@/app/(dashboard)/p/actions";

export type Side = "app-store" | "google-play";
const STORE: Record<Side, string> = { "app-store": "App Store", "google-play": "Google Play" };

export function appCardUrl(subject: string, side: Side, key: string, country: string): string {
  return side === "app-store"
    ? `/p/${subject}/app-store/app/${key}?country=${country}`
    : `/p/${subject}/google-play/app/${encodeURIComponent(key)}?country=${country}`;
}

/** App Store | Google Play, for a paired app: one app, two sides. */
export function StoreSwitch({ subject, side, pair, country }: { subject: string; side: Side; pair: Pair; country: string }) {
  return (
    <LinkSegments
      label="Store"
      items={(["app-store", "google-play"] as const).map((s) => ({
        href: appCardUrl(subject, s, s === "app-store" ? pair.appStoreId : pair.playPackage, country),
        label: STORE[s],
        current: s === side,
      }))}
    />
  );
}

/**
 * The other store on an app's card: its summary and the traffic of both sides when the
 * app is paired; otherwise suggestions to confirm and a field for the other store's link.
 */
export function PairPanel({
  subject,
  side,
  self,
  country,
  pair,
  other,
  otherTraffic,
  selfTraffic,
  suggestions,
}: {
  subject: string;
  side: Side;
  self: string;
  country: string;
  pair: Pair | null;
  other: SideSummary | null;
  otherTraffic: Traffic | null;
  selfTraffic: Traffic;
  suggestions: Suggestion[];
}) {
  const otherSide: Side = side === "app-store" ? "google-play" : "app-store";
  if (pair && other) {
    const otherKey = otherSide === "app-store" ? pair.appStoreId : pair.playPackage;
    const visits = (selfTraffic.visits + (otherTraffic?.visits ?? 0)) * DAYS_IN_MONTH;
    const installs = (selfTraffic.installs + (otherTraffic?.installs ?? 0)) * DAYS_IN_MONTH;
    return (
      <Card>
        <CardHeader
          title={`Also in ${STORE[otherSide]}`}
          description={pair.own ? "Our app in both stores, from the project settings." : "Paired by hand: the same app in both stores."}
        />
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-small">
          <AppName name={other.name} icon={other.icon} href={appCardUrl(subject, otherSide, otherKey, country)} strong />
          <span className="font-data text-muted-foreground">
            {other.rating !== null ? `${other.rating.toFixed(2)} stars` : "no rating"}
            {other.ratings !== null ? ` · ${other.ratings.toLocaleString("en")} ${other.ratingsNote}` : ""}
          </span>
          {(selfTraffic.queries > 0 || (otherTraffic?.queries ?? 0) > 0) && (
            <span className="text-muted-foreground">
              Both stores: <span className="font-data text-text-strong">≈{roughCount(visits)}</span> search visits a month, ≈{roughCount(installs)} installs (a model)
            </span>
          )}
          {!pair.own && (
            <form action={unlinkPairAction} className="ml-auto">
              <input type="hidden" name="subject" value={subject} />
              <input type="hidden" name="appStoreId" value={pair.appStoreId} />
              <button type="submit" className="text-small text-muted-foreground hover:text-danger">Not the same app</button>
            </form>
          )}
        </div>
      </Card>
    );
  }
  return (
    <Card>
      <CardHeader
        title={`Same app in ${STORE[otherSide]}?`}
        description={`Pair it with its ${STORE[otherSide]} listing to read one app with two sides. Suggestions come from names and developers Parallax has seen; nothing is paired until you confirm.`}
      />
      <div className="flex flex-col gap-4">
        {suggestions.length > 0 && (
          <ul className="flex flex-col divide-y divide-border-soft">
            {suggestions.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center gap-3 py-2 first:pt-0">
                <AppName name={s.name} icon={s.icon} href={appCardUrl(subject, otherSide, s.key, country)} />
                <span className="truncate text-caption text-muted-foreground">{s.developer ?? s.key}</span>
                <span className="ml-auto">
                  <PairForm
                    subject={subject}
                    side={side}
                    appStoreId={side === "app-store" ? self : s.key}
                    playPackage={side === "google-play" ? self : s.key}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
        <PairForm subject={subject} side={side} {...(side === "app-store" ? { appStoreId: self } : { playPackage: self })} manual />
      </div>
    </Card>
  );
}
