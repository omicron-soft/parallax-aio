import { cn } from "@/lib/utils";
import { iconSrc } from "@/lib/icon-proxy";

/** An app shown as its icon in a table that compares search results. */
export type Mark = { id: string; name: string; icon: string | null; href: string; external?: boolean };

/**
 * One app as a small icon, named on hover. `data-app` lets HighlightApps find every
 * appearance of the same app in the table. Without an icon: the first letter.
 */
/** dense: 24 px below a 1400 px window and 28 px above, so ten icons fit one line of the Positions table down to 1200 px. */
export function AppMark({ mark, note, size = 28, dense = false }: { mark: Mark; note?: string; size?: number; dense?: boolean }) {
  const label = note ? `${mark.name} · ${note}` : mark.name;
  return (
    <a
      href={mark.href}
      data-app={mark.id}
      title={label}
      aria-label={label}
      {...(mark.external ? { target: "_blank", rel: "noreferrer" } : {})}
      className={cn(
        "inline-flex shrink-0 rounded-[7px] ring-offset-2 ring-offset-surface-panel transition-[opacity,box-shadow] duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
        dense && "size-6 min-[1400px]:size-7",
      )}
      style={dense ? undefined : { width: size, height: size }}
    >
      {mark.icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote store icons
        <img src={iconSrc(mark.icon)!} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" className="size-full rounded-[7px] border border-border object-cover" />
      ) : (
        <span className="flex size-full items-center justify-center rounded-[7px] border border-border bg-surface-inset text-caption font-medium text-muted-foreground">
          {mark.name.slice(0, 1).toUpperCase()}
        </span>
      )}
    </a>
  );
}

/** A row of app icons; `counts` adds how many rows of the table each app is in to its name on hover. */
export function AppMarks({ marks, counts, of, className, dense = false }: { marks: Mark[]; counts?: Map<string, number>; of?: string; className?: string; dense?: boolean }) {
  return (
    <span className={cn("flex items-center", dense ? "gap-1 min-[1400px]:gap-1.5" : "gap-1.5", className)}>
      {marks.map((m) => {
        const n = counts?.get(m.id);
        return <AppMark key={m.id} mark={m} dense={dense} note={n && of ? `in ${n} of ${of}` : undefined} />;
      })}
    </span>
  );
}

/** How many of the given rows each app appears in. */
export function appearances(rows: Mark[][]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) for (const id of new Set(row.map((m) => m.id))) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

/**
 * An app in a table row: its icon, then its name cut at about 14 characters with "…",
 * the full name on hover. The same width everywhere, so columns line up.
 */
export function AppName({
  name,
  icon,
  href,
  external = false,
  id,
  strong = false,
  note,
  className,
}: {
  /** Added to the name on hover, e.g. how often the app appears. */
  note?: string;
  name: string;
  icon: string | null;
  href?: string;
  external?: boolean;
  /** Set it to let HighlightApps find the app. */
  id?: string;
  strong?: boolean;
  className?: string;
}) {
  const body = (
    <>
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote store icons
        <img src={iconSrc(icon)!} alt="" width={24} height={24} loading="lazy" referrerPolicy="no-referrer" className="size-6 shrink-0 rounded-[6px] border border-border object-cover" />
      ) : (
        <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-[6px] border border-border bg-surface-inset text-caption font-medium text-muted-foreground">
          {name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className={cn("max-w-[14ch] truncate", strong && "font-medium text-text-strong")}>{name}</span>
    </>
  );
  const cls = cn("inline-flex min-w-0 items-center gap-2 rounded-[6px] align-middle ring-offset-2 ring-offset-surface-panel", className);
  const title = note ? `${name} · ${note}` : name;
  if (!href) return <span className={cls} title={title}>{body}</span>;
  return (
    <a href={href} title={title} data-app={id} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} className={cn(cls, "hover:underline")}>
      {body}
    </a>
  );
}
