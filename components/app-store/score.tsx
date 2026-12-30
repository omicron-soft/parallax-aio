const TONE = {
  popularity: "var(--series-1)",
  difficulty: "var(--rating-1)",
  opportunity: "var(--rating-5)",
  visibility: "var(--series-3)",
  conversion: "var(--series-2)",
} as const;

const LABEL = { popularity: "Popularity", difficulty: "Difficulty", opportunity: "Opportunity", visibility: "Visibility", conversion: "Conversion", rating: "Rating" } as const;

const SIZE = 34;
const STROKE = 3.5;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

/** The ring itself: filled to `fill` percent in `colour`, `text` inside. */
function Ring({ fill, colour, text, title }: { fill: number; colour: string; text: string; title: string }) {
  const f = Math.max(0, Math.min(100, fill));
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: SIZE, height: SIZE }} title={title}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden className="-rotate-90">
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--border)" strokeWidth={STROKE} />
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={colour} strokeWidth={STROKE} strokeLinecap="round" strokeDasharray={`${(C * Math.max(f, 2)) / 100} ${C}`} />
      </svg>
      <span className="absolute font-data text-[11px] leading-none text-text-strong">{text}</span>
      <span className="sr-only">{title}</span>
    </span>
  );
}

function Missing({ label }: { label: string }) {
  return <span className="inline-flex w-[34px] justify-center text-muted-foreground" title={`${label}: not known yet`}>–</span>;
}

/** A 0–100 score as a small ring filled to the score, the number inside; a dash when not scored yet. */
export function ScoreRing({ value, kind }: { value: number | null; kind: keyof typeof TONE }) {
  if (value === null) return <Missing label={LABEL[kind]} />;
  const v = Math.round(Math.max(0, Math.min(100, value)));
  return <Ring fill={v} colour={TONE[kind]} text={String(v)} title={`${LABEL[kind]} ${v} of 100`} />;
}

/** Stars as a ring: filled to the share of 5, coloured like the rating mix (1 red … 5 green). */
export function RatingRing({ value }: { value: number | null }) {
  if (value === null || value <= 0) return <Missing label={LABEL.rating} />;
  const step = value >= 4.5 ? 5 : value >= 4 ? 4 : value >= 3 ? 3 : value >= 2 ? 2 : 1;
  return <Ring fill={(value / 5) * 100} colour={`var(--rating-${step})`} text={value.toFixed(1)} title={`Rating ${value.toFixed(2)} of 5`} />;
}

/** A share in percent as a ring filled to it; one decimal under 10 %. A dash when unknown. */
export function ShareRing({ value, title }: { value: number | null; title: string }) {
  if (value === null) return <Missing label={title} />;
  const text = value < 10 ? value.toFixed(1) : String(Math.round(value));
  return <Ring fill={value} colour={TONE.conversion} text={text} title={`${title}: ${value.toFixed(1)} %`} />;
}
