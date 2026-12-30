import type { Consequence } from "@/components/ui/confirm-action";

/** What stopping an app in one country does, in the words the confirmation shows. */
export function stopConsequences(country: string, list: string, where = "below on this page", store: "app-store" | "play" = "app-store"): Consequence[] {
  const play = store === "play";
  return [
    {
      label: "Stops",
      text: play
        ? `The daily reading of its Google Play page in ${country}. Other countries are not affected.`
        : `Its daily snapshot and new reviews in ${country}. Other countries are not affected.`,
    },
    { label: "Stays", text: play ? "Every reading so far, with its updates." : "Every snapshot, version and review collected so far." },
    {
      label: "Lost",
      text: play
        ? "The days while it is stopped: ratings and installs of those days are never read."
        : "The days while it is stopped: ratings of those days are never read. Reviews come back later, as far as the store's latest 500 reach.",
    },
    { label: "Undo", text: `Follow again, under ${list} ${country}, ${where}.` },
  ];
}
