import Link from "next/link";
import { explain, roughCount, type Estimate } from "@/lib/estimate/model";

/**
 * A modelled number, marked as one: "≈" with two significant digits, how it was made
 * on hover, and a link to the model in Settings. "–" when there is nothing to estimate.
 */
export function Estimated({ estimate, value, title }: { estimate?: Estimate | null; value?: number | null; title?: string }) {
  const n = estimate ? estimate.installs : value ?? null;
  if (n === null || n === undefined) return <span className="text-muted-foreground" title={title ?? "Popularity not scored yet"}>–</span>;
  return (
    <Link href="/settings#install-estimate" title={estimate ? explain(estimate) : title} className="font-data text-text hover:underline">
      ≈{roughCount(n)}
    </Link>
  );
}
