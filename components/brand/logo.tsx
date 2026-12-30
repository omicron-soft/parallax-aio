// The Parallax mark: two discs, the near one filled and shifted against the far
// outline, the way a nearby object shifts against the background. The word is
// set in the app's own font (Inter), so it needs no path data.

export type LogoVariant = "lockup" | "mark" | "stacked";

export const MARK = {
  viewBox: "0 0 32 32",
  far: { cx: 12, cy: 16, r: 9 },
  near: { cx: 20, cy: 16, r: 9 },
} as const;

/**
 * The Parallax logo. The mark uses the brand colour, the word follows the text
 * colour. Size it with a height class only, e.g. "h-6 w-auto".
 */
export function Logo({
  variant = "lockup",
  className = "",
  decorative = false,
}: {
  variant?: LogoVariant;
  className?: string;
  /** Inside a link that already says "Parallax": hide the svg from assistive tech. */
  decorative?: boolean;
}) {
  const withWord = variant !== "mark";
  const stacked = variant === "stacked";
  const viewBox = !withWord ? MARK.viewBox : stacked ? "0 0 120 66" : "0 0 136 32";
  const mark = stacked ? "translate(44 0)" : undefined;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": "Parallax" })}
      className={["block w-auto overflow-visible", className].filter(Boolean).join(" ")}
    >
      <g transform={mark}>
        <circle {...MARK.far} fill="none" stroke="var(--brand-500)" strokeWidth={3} />
        <circle {...MARK.near} fill="var(--brand-500)" fillOpacity={0.9} />
      </g>
      {withWord && (
        <text
          x={stacked ? 60 : 38}
          y={stacked ? 60 : 23}
          textAnchor={stacked ? "middle" : "start"}
          fill="currentColor"
          style={{ fontFamily: "var(--font-sans), Inter, sans-serif", fontSize: 22, fontWeight: 650, letterSpacing: "-0.02em" }}
        >
          Parallax
        </text>
      )}
    </svg>
  );
}
