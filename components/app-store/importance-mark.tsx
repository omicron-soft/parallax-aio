import { Pill } from "@/components/ui/pill";

/** A query's importance as set on Keywords: Core and Exploratory are marked, Secondary is the default and carries none. */
export function ImportanceMark({ importance }: { importance: string | undefined }) {
  if (importance === "core") return <Pill tone="brand">Core</Pill>;
  if (importance === "exploratory") return <Pill tone="muted">Exploratory</Pill>;
  return null;
}

/** "New in top 10" before there are two daily readings to compare. */
export const NO_EARLIER = { label: "No earlier reading", title: "Newcomers show once there is a reading from an earlier day to compare with." } as const;
