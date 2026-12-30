/** A country's flag (public/flags, from country-flag-icons, MIT) beside its two-letter code. */
export function Flag({ code, size = 16 }: { code: string; size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a static SVG from public/flags
    <img
      src={`/flags/${code.toUpperCase()}.svg`}
      alt=""
      width={Math.round(size * 1.5)}
      height={size}
      style={{ width: Math.round(size * 1.5), height: size }}
      className="inline-block shrink-0 rounded-[2px] border border-border object-cover"
    />
  );
}

export function CountryCode({ code }: { code: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Flag code={code} size={12} />
      <span className="font-data">{code.toUpperCase()}</span>
    </span>
  );
}
