// Charts drawn as plain SVG on the server: no chart library, colours from the
// theme (series and rating tokens in app/globals.css). A null value is "no
// data" and leaves a gap; it is never drawn as zero.

export const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-6)", "var(--series-5)"];
export const OWN = "var(--button-primary)";
export const RATING_COLOURS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: "var(--rating-1)",
  2: "var(--rating-2)",
  3: "var(--rating-3)",
  4: "var(--rating-4)",
  5: "var(--rating-5)",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-03" → "Mar 26". */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-");
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
}

function niceMax(value: number): number {
  if (value <= 5) return 5;
  const step = 10 ** Math.floor(Math.log10(value));
  return Math.ceil(value / step) * step;
}

type Frame = { width: number; height: number; left: number; right: number; top: number; bottom: number };

function Axes({ frame, max, labels, every, format = monthLabel }: { frame: Frame; max: number; labels: string[]; every: number; format?: (l: string) => string }) {
  const { width, height, left, right, top, bottom } = frame;
  const y = (v: number) => top + (1 - v / max) * (height - top - bottom);
  const x = (i: number) => left + ((i + 0.5) * (width - left - right)) / labels.length;
  return (
    <g>
      {[0, max / 2, max].map((t) => (
        <g key={t}>
          <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} stroke="var(--border-soft)" />
          <text x={left - 6} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground font-data text-[11px]">
            {Number.isInteger(t) ? t : t.toFixed(1)}
          </text>
        </g>
      ))}
      {labels.map((l, i) =>
        i % every === 0 || i === labels.length - 1 ? (
          <text key={l} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground font-data text-[11px]">
            {format(l)}
          </text>
        ) : null
      )}
    </g>
  );
}

export type LineSeries = { name: string; colour: string; values: (number | null)[]; strong?: boolean };

/** Several series over the same months. */
/** An axis number that fits the 36 px gutter: 1,200 → 1.2k, 250,000 → 250k, 3,400,000 → 3.4M. */
export function compactTick(n: number): string {
  const a = Math.abs(n);
  const short = (v: number, unit: string) => `${Number.isInteger(v) ? v : Number(v.toFixed(1))}${unit}`;
  if (a >= 1e6) return short(n / 1e6, "M");
  if (a >= 1e4) return short(Math.round(n / 1e3), "k");
  if (a >= 1e3) return short(n / 1e3, "k");
  return String(n);
}

export function LineChart({
  labels,
  series,
  height = 240,
  unit,
  format = monthLabel,
  legendTotals = true,
  min,
}: {
  labels: string[];
  series: LineSeries[];
  height?: number;
  unit?: string;
  format?: (l: string) => string;
  /** The legend sums each series; turn off for values that do not add up (averages). */
  legendTotals?: boolean;
  /** Lowest value on the axis, e.g. 1 for star ratings; 0 by default. */
  min?: number;
}) {
  const frame: Frame = { width: 760, height, left: 36, right: 12, top: 12, bottom: 28 };
  const values = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const floor = min ?? 0;
  const max = min !== undefined ? Math.max(min + 1, Math.ceil(Math.max(...values, min + 1))) : niceMax(Math.max(1, ...values));
  const y = (v: number) => frame.top + (1 - (v - floor) / (max - floor)) * (frame.height - frame.top - frame.bottom);
  const x = (i: number) => frame.left + ((i + 0.5) * (frame.width - frame.left - frame.right)) / labels.length;
  const every = Math.max(1, Math.ceil(labels.length / 8));
  return (
    <div className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${frame.width} ${frame.height}`} className="h-auto w-full" role="img" aria-label={unit ?? "Chart"}>
        {floor === 0 ? (
          <Axes frame={frame} max={max} labels={labels} every={every} format={format} />
        ) : (
          <g>
            {[floor, (floor + max) / 2, max].map((t) => (
              <g key={t}>
                <line x1={frame.left} x2={frame.width - frame.right} y1={y(t)} y2={y(t)} stroke="var(--border-soft)" />
                <text x={frame.left - 6} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground font-data text-[11px]">{compactTick(t)}</text>
              </g>
            ))}
            {labels.map((l, i) =>
              i % every === 0 || i === labels.length - 1 ? (
                <text key={l} x={x(i)} y={frame.height - 8} textAnchor="middle" className="fill-muted-foreground font-data text-[11px]">{format(l)}</text>
              ) : null
            )}
          </g>
        )}
        {series.map((s) => {
          const segments: string[][] = [];
          let current: string[] = [];
          s.values.forEach((v, i) => {
            if (v === null) {
              if (current.length) segments.push(current);
              current = [];
            } else current.push(`${x(i)},${y(v)}`);
          });
          if (current.length) segments.push(current);
          return (
            <g key={s.name}>
              {segments.map((seg, i) =>
                seg.length === 1 ? (
                  <circle key={i} cx={seg[0].split(",")[0]} cy={seg[0].split(",")[1]} r={3} fill={s.colour} />
                ) : (
                  <polyline key={i} points={seg.join(" ")} fill="none" stroke={s.colour} strokeWidth={s.strong ? 3 : 2} strokeLinejoin="round" />
                )
              )}
              {s.values.map((v, i) =>
                v === null ? null : (
                  <circle key={i} cx={x(i)} cy={y(v)} r={7} fill="transparent">
                    <title>{`${s.name}, ${format(labels[i])}: ${Number.isInteger(v) ? v.toLocaleString("en") : v.toFixed(2)}${unit ? ` ${unit}` : ""}`}</title>
                  </circle>
                )
              )}
            </g>
          );
        })}
      </svg>
      <Legend
        items={series.map((s) => ({ name: s.name, colour: s.colour, strong: s.strong, value: legendTotals ? s.values.reduce<number>((a, v) => a + (v ?? 0), 0) : undefined }))}
        unit={legendTotals ? unit : undefined}
      />
    </div>
  );
}

export function Legend({ items, unit }: { items: { name: string; colour: string; value?: number; strong?: boolean }[]; unit?: string }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-small">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-2">
          <span className="inline-block size-2.5 rounded-full" style={{ background: i.colour }} aria-hidden />
          <span className={i.strong ? "font-medium text-text-strong" : "text-text"}>{i.name}</span>
          {i.value !== undefined && (
            <span className="font-data text-muted-foreground">
              {i.value.toLocaleString("en")}
              {unit ? ` ${unit}` : ""}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Reviews per month, stacked by star rating, with release markers under the bars. */
export function StackedMonthlyBars({
  labels,
  stars,
  releases = [],
  height = 240,
}: {
  labels: string[];
  stars: Record<1 | 2 | 3 | 4 | 5, (number | null)[]>;
  releases?: { month: string; version: string }[];
  height?: number;
}) {
  const frame: Frame = { width: 760, height: height + (releases.length ? 18 : 0), left: 36, right: 12, top: 12, bottom: 28 + (releases.length ? 18 : 0) };
  const totals = labels.map((_, i) => ([1, 2, 3, 4, 5] as const).reduce<number | null>((a, s) => (stars[s][i] === null ? a : (a ?? 0) + (stars[s][i] ?? 0)), null));
  const max = niceMax(Math.max(1, ...totals.filter((t): t is number => t !== null)));
  const plotH = frame.height - frame.top - frame.bottom;
  const band = (frame.width - frame.left - frame.right) / labels.length;
  const x = (i: number) => frame.left + i * band;
  const releaseBy = new Map<number, string[]>();
  for (const r of releases) {
    const i = labels.indexOf(r.month);
    if (i >= 0) releaseBy.set(i, [...(releaseBy.get(i) ?? []), r.version]);
  }
  return (
    <div className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${frame.width} ${frame.height}`} className="h-auto w-full" role="img" aria-label="Reviews per month by rating">
        <Axes frame={frame} max={max} labels={labels} every={3} />
        {labels.map((label, i) => {
          if (totals[i] === null)
            return (
              <rect key={label} x={x(i) + band * 0.15} y={frame.top} width={band * 0.7} height={plotH} fill="none" stroke="var(--line-strong)" strokeDasharray="3 3">
                <title>{`${monthLabel(label)}: no data (older than the reviews the store still serves)`}</title>
              </rect>
            );
          let base = frame.top + plotH;
          return (
            <g key={label}>
              {([1, 2, 3, 4, 5] as const).map((s) => {
                const v = stars[s][i] ?? 0;
                if (!v) return null;
                const h = (v / max) * plotH;
                base -= h;
                return <rect key={s} x={x(i) + band * 0.15} y={base} width={band * 0.7} height={h} fill={RATING_COLOURS[s]} />;
              })}
              <rect x={x(i)} y={frame.top} width={band} height={plotH} fill="transparent">
                <title>{`${monthLabel(label)}: ${totals[i]} reviews · ${([5, 4, 3, 2, 1] as const).map((s) => `${s} stars: ${stars[s][i] ?? 0}`).join(", ")}`}</title>
              </rect>
              {releaseBy.has(i) && (
                <g>
                  <line x1={x(i) + band / 2} x2={x(i) + band / 2} y1={frame.top + plotH + 4} y2={frame.top + plotH + 12} stroke="var(--text-strong)" strokeWidth={2} />
                  <circle cx={x(i) + band / 2} cy={frame.top + plotH + 14} r={3} fill="var(--text-strong)">
                    <title>{`Released in ${monthLabel(label)}: ${releaseBy.get(i)!.join(", ")}`}</title>
                  </circle>
                </g>
              )}
            </g>
          );
        })}
      </svg>
      <Legend items={([5, 4, 3, 2, 1] as const).map((s) => ({ name: `${s} stars`, colour: RATING_COLOURS[s] }))} />
      {releases.length > 0 && <p className="text-caption text-muted-foreground">Dots under the bars: months with a new version ({releases.length} in this period).</p>}
    </div>
  );
}

/** A small trend line for a table row. */
export function Sparkline({ values, colour = "var(--series-1)", width = 96, height = 24 }: { values: (number | null)[]; colour?: string; width?: number; height?: number }) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return <span className="text-caption text-muted-foreground">–</span>;
  const max = Math.max(1, ...known);
  const step = width / (values.length - 1);
  const points = values.map((v, i) => (v === null ? null : `${i * step},${height - 2 - (v / max) * (height - 4)}`)).filter(Boolean);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} aria-hidden className="inline-block align-middle">
      <polyline points={points.join(" ")} fill="none" stroke={colour} strokeWidth={1.75} strokeLinejoin="round" />
    </svg>
  );
}

/** Shares of 1 to 5 stars as one bar. */
export function RatingMix({ counts, width = 120 }: { counts: Record<1 | 2 | 3 | 4 | 5, number>; width?: number }) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (!total) return <span className="text-caption text-muted-foreground">–</span>;
  let x = 0;
  return (
    <svg viewBox={`0 0 ${width} 10`} width={width} height={10} className="inline-block rounded-sm align-middle" role="img"
      aria-label={([5, 4, 3, 2, 1] as const).map((s) => `${s} stars ${counts[s]}`).join(", ")}>
      {([1, 2, 3, 4, 5] as const).map((s) => {
        const w = (counts[s] / total) * width;
        const rect = <rect key={s} x={x} y={0} width={w} height={10} fill={RATING_COLOURS[s]} />;
        x += w;
        return rect;
      })}
    </svg>
  );
}

// ============ Keyword performance ============

const BAND_COLOURS: Record<string, string> = {
  "1": "var(--rating-5)",
  "2–3": "var(--rating-4)",
  "4–10": "var(--series-1)",
  "11–50": "var(--series-5)",
  "51+": "var(--line-strong)",
  "Not ranked": "var(--surface-inset)",
};

/** Queries per rank band and day, stacked, best band at the bottom. */
export function BandBars({ days, counts, order, format }: { days: string[]; counts: Record<string, number[]>; order: readonly string[]; format: (d: string) => string }) {
  const width = 760;
  const height = 220;
  const pad = { left: 36, right: 12, top: 12, bottom: 28 };
  const total = Math.max(1, ...days.map((_, i) => order.reduce((a, b) => a + (counts[b]?.[i] ?? 0), 0)));
  const plotH = height - pad.top - pad.bottom;
  const bandW = (width - pad.left - pad.right) / Math.max(days.length, 1);
  const every = Math.max(1, Math.ceil(days.length / 8));
  return (
    <div className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Queries per rank band">
        {[0, total / 2, total].map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={pad.top + plotH - (t / total) * plotH} y2={pad.top + plotH - (t / total) * plotH} stroke="var(--border-soft)" />
            <text x={pad.left - 6} y={pad.top + plotH - (t / total) * plotH + 4} textAnchor="end" className="fill-muted-foreground font-data text-[11px]">{Math.round(t)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          let base = pad.top + plotH;
          const x = pad.left + i * bandW + bandW * 0.15;
          return (
            <g key={d}>
              {order.map((b) => {
                const v = counts[b]?.[i] ?? 0;
                if (!v) return null;
                const h = (v / total) * plotH;
                base -= h;
                return <rect key={b} x={x} y={base} width={bandW * 0.7} height={h} fill={BAND_COLOURS[b]} stroke={b === "Not ranked" ? "var(--border-color)" : undefined} />;
              })}
              <rect x={pad.left + i * bandW} y={pad.top} width={bandW} height={plotH} fill="transparent">
                <title>{`${format(d)}: ${order.map((b) => `${b}: ${counts[b]?.[i] ?? 0}`).join(", ")}`}</title>
              </rect>
              {(i % every === 0 || i === days.length - 1) && (
                <text x={pad.left + (i + 0.5) * bandW} y={height - 8} textAnchor="middle" className="fill-muted-foreground font-data text-[11px]">{format(d)}</text>
              )}
            </g>
          );
        })}
      </svg>
      <Legend items={order.map((b) => ({ name: b === "Not ranked" ? "Not in the 200 results" : `Rank ${b}`, colour: BAND_COLOURS[b] }))} />
    </div>
  );
}

function cellColour(p: number | null | undefined): { bg: string; fg: string } {
  if (p === undefined) return { bg: "transparent", fg: "var(--text-faint)" };
  if (p === null) return { bg: "var(--surface-inset)", fg: "var(--text-muted)" };
  if (p === 1) return { bg: "var(--rating-5)", fg: "var(--surface-panel)" };
  if (p <= 3) return { bg: "var(--rating-4)", fg: "var(--surface-panel)" };
  if (p <= 10) return { bg: "var(--series-1)", fg: "var(--surface-panel)" };
  if (p <= 50) return { bg: "var(--series-5)", fg: "var(--surface-panel)" };
  return { bg: "var(--line-strong)", fg: "var(--text-strong)" };
}

/** Rows of queries, columns of days or countries; each cell the app's position, coloured by band. */
export function Heatmap({
  columns,
  rows,
  columnLabel,
  empty = "–",
  trailing,
  depth = 200,
}: {
  columns: string[];
  rows: { term: string; cells: (number | null | undefined)[] }[];
  columnLabel: (c: string) => React.ReactNode;
  empty?: string;
  /** One more column after the cells, e.g. an estimate per query. */
  trailing?: { label: React.ReactNode; cell: (term: string) => React.ReactNode };
  /** How many results a reading holds: 200 in the App Store, 30 in Google Play. */
  depth?: number;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-caption">
        <thead>
          <tr>
            <th className="sticky left-0 bg-surface-panel pr-3 text-left font-medium text-muted-foreground">Query</th>
            {columns.map((c) => (
              <th key={c} className="min-w-9 px-1 text-center font-data font-normal whitespace-nowrap text-muted-foreground">{columnLabel(c)}</th>
            ))}
            {trailing && <th className="pl-3 text-right font-medium whitespace-nowrap text-muted-foreground">{trailing.label}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.term}>
              <th className="sticky left-0 max-w-[220px] truncate bg-surface-panel pr-3 text-left font-data font-normal text-text-strong" title={r.term}>{r.term}</th>
              {r.cells.map((p, i) => {
                const c = cellColour(p);
                return (
                  <td key={i} className="h-7 min-w-9 rounded-[3px] px-1 text-center font-data" style={{ background: c.bg, color: c.fg }}
                    title={p === undefined ? "not followed here" : p === null ? `not in the first ${depth}` : `#${p}`}>
                    {p === undefined ? "" : p === null ? empty : p}
                  </td>
                );
              })}
              {trailing && <td className="pl-3 text-right whitespace-nowrap">{trailing.cell(r.term)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
