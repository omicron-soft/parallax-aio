import type { HistorySeries } from "@/lib/app-store/queries";
import { formatDay } from "@/lib/format";

// Competitor lines from the theme's series tokens; our app is always the primary red.
const COLOURS = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)"];

/**
 * Position over time, 1 at the top. One line per app; a reading where the app
 * was not in the results leaves a gap, never a made-up position.
 */
export function PositionChart({ days, series }: { days: string[]; series: HistorySeries[] }) {
  const width = 720;
  const height = 220;
  const pad = { top: 12, right: 16, bottom: 28, left: 36 };
  const worst = Math.max(5, ...series.flatMap((s) => s.points.map((p) => p.position)));
  const x = (i: number) => (days.length === 1 ? width / 2 : pad.left + (i * (width - pad.left - pad.right)) / (days.length - 1));
  const y = (position: number) => pad.top + ((position - 1) * (height - pad.top - pad.bottom)) / Math.max(1, worst - 1);
  const ticks = [...new Set([1, Math.ceil(worst / 2), worst])];
  const dayIndex = new Map(days.map((d, i) => [d, i]));
  let other = 0;
  const coloured = series.map((s) => ({ ...s, colour: s.own ? "var(--button-primary)" : COLOURS[other++ % COLOURS.length] }));

  return (
    <div className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Position history">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--border-soft)" />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" className="fill-muted-foreground font-data text-[11px]">
              {t}
            </text>
          </g>
        ))}
        {days.map((d, i) => (
          <text key={d} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground font-data text-[11px]">
            {formatDay(d)}
          </text>
        ))}
        {coloured.map((s) => {
          const segments: string[][] = [];
          let current: string[] = [];
          days.forEach((d) => {
            const point = s.points.find((p) => p.day === d);
            if (point) current.push(`${x(dayIndex.get(d)!)},${y(point.position)}`);
            else if (current.length) {
              segments.push(current);
              current = [];
            }
          });
          if (current.length) segments.push(current);
          return (
            <g key={s.appId}>
              {segments.map((seg, i) => (
                <polyline key={i} points={seg.join(" ")} fill="none" stroke={s.colour} strokeWidth={s.own ? 3 : 2} />
              ))}
              {s.points.map((p) => (
                <circle key={p.day} cx={x(dayIndex.get(p.day)!)} cy={y(p.position)} r={s.own ? 4.5 : 3.5} fill={s.colour}>
                  <title>{`${s.name}: ${p.position} on ${formatDay(p.day)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-small">
        {coloured.map((s) => (
          <li key={s.appId} className="flex items-center gap-2">
            <span className="inline-block size-2.5 rounded-full" style={{ background: s.colour }} aria-hidden />
            <span className={s.own ? "font-medium text-text-strong" : "text-text"}>{s.name}</span>
            <span className="font-data text-muted-foreground">{s.points.at(-1)?.position ?? "–"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
