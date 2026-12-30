import { Pill } from "@/components/ui/pill";

/** An app's place in our watch list, said the same way in both stores. */
export function FollowStatus({ origin }: { origin: string | null | undefined }) {
  if (origin === "own") return <Pill tone="brand">Ours</Pill>;
  if (origin === "auto") return <span title="Picked automatically: often in the top 10 of our queries"><Pill tone="neutral">Followed</Pill></span>;
  if (origin === "manual") return <span title="Added by hand"><Pill tone="neutral">Followed</Pill></span>;
  // A pill too, so a row is as tall whether the app is followed or not.
  return <Pill tone="muted">Not followed</Pill>;
}
