import { cn } from "@/lib/utils";

/**
 * A number tile: a small label, the value in mono, an optional line under it.
 * `value={null}` is "nothing yet": a dashed tile with a dash, never a zero.
 */
export function Stat({
  label,
  value,
  sub,
  compact = false,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode | null;
  sub?: React.ReactNode;
  /** A low tile of one fixed height: label, value and a one-line note, cut when longer (full text on hover). */
  compact?: boolean;
  className?: string;
}) {
  const empty = value === null;
  if (compact) {
    return (
      <div
        className={cn(
          "flex h-[92px] min-w-0 flex-col justify-between rounded-xl px-4 py-3",
          empty ? "border border-dashed border-line-strong" : "border border-border bg-surface-panel",
          className
        )}
      >
        <p className="truncate text-small text-muted-foreground">{label}</p>
        <p className={cn("truncate font-data text-[22px] leading-7", empty ? "text-muted-foreground" : "font-medium text-text-strong")}>
          {empty ? (
            <>
              <span aria-hidden>&#8211;</span>
              <span className="sr-only">Nothing yet</span>
            </>
          ) : (
            value
          )}
        </p>
        <p className="truncate text-caption text-muted-foreground" title={typeof sub === "string" ? sub : undefined}>{sub ?? "\u00a0"}</p>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-xl p-card",
        empty ? "border border-dashed border-line-strong" : "border border-border bg-surface-panel",
        className
      )}
    >
      <p className="text-small text-muted-foreground">{label}</p>
      {empty ? (
        <p className="font-data text-stat text-muted-foreground">
          <span aria-hidden>&#8211;</span>
          <span className="sr-only">Nothing yet</span>
        </p>
      ) : (
        <p className="font-data text-stat font-medium text-text-strong">{value}</p>
      )}
      {sub && <div className="text-caption text-muted-foreground">{sub}</div>}
    </div>
  );
}
