import Link from "next/link";
import { cn } from "@/lib/utils";
import { iconSrc } from "@/lib/icon-proxy";
import { Flag } from "@/components/projects/flag";
import { StarIcon } from "@/components/icons";

const REGIONS = new Intl.DisplayNames(["en"], { type: "region" });

/** ["gb", "de", "pl"] → "United Kingdom, Germany and Poland". */
export function listCountries(codes: string[]): string {
  const names = codes.map(countryName);
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "de" → "Germany". App Store country codes are ISO 3166 alpha-2. */
export function countryName(code: string): string {
  try {
    return REGIONS.of(code.toUpperCase()) ?? code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** Links drawn as a segmented control: one choice, all visible. */
export function LinkSegments({
  label,
  items,
  className,
  keepScroll = false,
}: {
  label: string;
  items: { href: string; label: React.ReactNode; current: boolean }[];
  className?: string;
  /** Stay at the same place on the page: for switches that change the data, not the page. */
  keepScroll?: boolean;
}) {
  return (
    <nav aria-label={label} className={cn("inline-flex w-fit flex-wrap rounded-md border border-border bg-surface-inset p-0.5", className)}>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          scroll={!keepScroll}
          aria-current={item.current ? "page" : undefined}
          className={cn(
            "h-8 rounded-[5px] px-3 text-small leading-8 font-medium whitespace-nowrap transition-colors",
            item.current ? "bg-surface-panel text-text-strong shadow-atom-1" : "text-muted-foreground hover:text-text-strong"
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

export type StoreKey = "app-store" | "google-play";
export type StoreView = "positions" | "keywords" | "performance" | "competitors" | "funnel";

const STORE_LABEL: Record<StoreKey, string> = { "app-store": "App Store", "google-play": "Google Play" };
const VIEW_LABEL: Record<StoreView, string> = { positions: "Positions", keywords: "Keywords", performance: "Performance", competitors: "Competitors", funnel: "Funnel" };

/** Where a view of a store lives. Keywords is one list for the project; it remembers the store for the way back. */
export function storeViewHref(subject: string, store: StoreKey, view: StoreView, country: string): string {
  if (view === "keywords") return `/p/${subject}/keywords?${new URLSearchParams({ country, store })}`;
  const base = `/p/${subject}/${store}`;
  return `${view === "positions" ? base : `${base}/${view}`}?country=${country}`;
}

/**
 * The top bar of the store views: App Store / Google Play (the stores switched on for the
 * project); then Positions, Keywords, Performance, Competitors, Funnel; then the countries.
 * Switching the store keeps the view and the country.
 */
export function StoreNav({
  subject,
  stores,
  store,
  view,
  countries,
  country,
}: {
  subject: string;
  stores: StoreKey[];
  store: StoreKey;
  view: StoreView;
  countries: string[];
  country: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {stores.length > 1 && (
        <LinkSegments
          label="Store"
          keepScroll
          items={stores.map((s) => ({ href: storeViewHref(subject, s, view, country), label: STORE_LABEL[s], current: s === store }))}
        />
      )}
      <LinkSegments
        label="View"
        items={(Object.keys(VIEW_LABEL) as StoreView[]).map((v) => ({ href: storeViewHref(subject, store, v, country), label: VIEW_LABEL[v], current: v === view }))}
      />
      <CountryLinks countries={countries} country={country} href={(c) => storeViewHref(subject, store, view, c)} />
    </div>
  );
}

/** Countries as flags with their codes; the full name on hover. Kept to the right of the bar. */
export function CountryLinks({ countries, country, href }: { countries: string[]; country: string; href: (code: string) => string }) {
  return (
    <div className="ml-auto flex justify-end">
    <LinkSegments
      label="Country"
      keepScroll
      items={countries.map((c) => ({
        href: href(c),
        label: (
          <span className="inline-flex items-center gap-1.5" title={countryName(c)}>
            <Flag code={c} size={12} />
            <span className="font-data">{c.toUpperCase()}</span>
          </span>
        ),
        current: c === country,
      }))}
    />
    </div>
  );
}

/** A store icon from Apple's CDN. */
export function AppArtwork({ src, size = 32 }: { src: string | null; size?: number }) {
  if (!src) return <span className="inline-block shrink-0 rounded-lg bg-surface-inset" style={{ width: size, height: size }} aria-hidden />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- remote App Store artwork, no image optimiser config for it
    <img
      src={iconSrc(src)!}
      alt=""
      width={size}
      height={size}
      // A square of its own size: inside a flex row it must not stretch with the text beside it.
      style={{ width: size, height: size }}
      className="aspect-square shrink-0 self-start rounded-lg border border-border object-cover"
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center whitespace-nowrap" role="img" aria-label={`${rating} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon key={n} className={n <= rating ? "text-warning" : "text-text-faint"} />
      ))}
    </span>
  );
}
