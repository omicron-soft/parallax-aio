import { AppArtwork } from "@/components/app-store/nav";

/** Apps no longer followed in this country, each with Follow again. */
export function StoppedList({
  items,
  action,
  hidden,
}: {
  items: { key: string; name: string; iconUrl: string | null; fields: Record<string, string> }[];
  action: (form: FormData) => Promise<void>;
  hidden?: Record<string, string>;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border-soft">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
          <AppArtwork src={i.iconUrl} size={28} />
          <span className="min-w-0 flex-1 truncate text-small text-text-strong">{i.name}</span>
          <form action={action}>
            {Object.entries({ ...hidden, ...i.fields }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <button type="submit" className="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-panel px-3 text-small font-medium text-text-strong hover:bg-surface-hover">
              Follow again
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}
