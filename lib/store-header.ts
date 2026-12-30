import { formatDay } from "@/lib/format";
import type { CollectionStatus } from "@/lib/app-store/queries";

export type StoreView = "positions" | "keywords" | "performance" | "competitors" | "funnel";
export type StoreKey = "app-store" | "google-play";

const VIEW: Record<StoreView, string> = { positions: "Positions", keywords: "Keywords", performance: "Performance", competitors: "Competitors", funnel: "Funnel" };
const STORE: Record<StoreKey, string> = { "app-store": "App Store", "google-play": "Google Play" };
/** The store's name inside a sentence. */
const IN: Record<StoreKey, string> = { "app-store": "the App Store", "google-play": "Google Play" };

/** One line per view; only the store's name changes, so switching stores moves nothing. */
const ABOUT: Record<StoreView, (store: string) => string> = {
  positions: (s) => `Where each of our queries ranks in ${s}, read every day.`,
  keywords: (s) => `The queries we follow, and how promising each is in ${s}.`,
  performance: (s) => `How visible the apps in our searches are in ${s}.`,
  competitors: (s) => `The apps in our searches in ${s}: ratings, updates, followed or not.`,
  funnel: (s) => `Our app in ${s}, as the store's console counts it: from being seen to being installed.`,
};

/**
 * The header of every store view, the same block everywhere: "<View> · <Store> · <Project>",
 * one line about it, and the store's last collection.
 */
export function storeHeader(view: StoreView, store: StoreKey, project: string, status: CollectionStatus) {
  return {
    title: `${VIEW[view]} · ${STORE[store]} · ${project}`,
    description: ABOUT[view](IN[store]),
    slot: { kind: "as-of" as const, date: status.lastObservedAt },
    meta: `Last collection ${status.day ? formatDay(status.day) : "–"} · ${status.ok} of ${status.total} searches`,
  };
}

const CONSOLE: Record<StoreKey, string> = { "app-store": "App Store Connect", "google-play": "the Play Console" };

/** The funnel's header: the same block as every store view, dated by the newest day the console reported. */
export function funnelHeader(store: StoreKey, project: string, lastDay: string | null) {
  return {
    title: `${VIEW.funnel} · ${STORE[store]} · ${project}`,
    description: ABOUT.funnel(IN[store]),
    slot: { kind: "as-of" as const, date: lastDay ? new Date(`${lastDay}T00:00:00Z`) : null },
    meta: lastDay ? `Figures up to ${formatDay(lastDay)} · from ${CONSOLE[store]}` : `No figures from ${CONSOLE[store]} yet`,
  };
}
