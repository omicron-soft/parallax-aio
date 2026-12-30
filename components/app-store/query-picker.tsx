"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type QueryOption = { term: string; position: number | null };

/** Chooses the query that Top 10 and Position history show; the choice lives in the URL. */
export function QueryPicker({ options, value, hrefFor }: { options: QueryOption[]; value: string; hrefFor: Record<string, string> }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const items = options.map((o) => ({ value: o.term, label: o.term }));
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor="query-picker" className="text-small font-medium text-text-strong">
        Query
      </label>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => {
          const href = hrefFor[String(next)];
          if (href) startTransition(() => router.push(href, { scroll: false }));
        }}
      >
        <SelectTrigger id="query-picker" className="max-w-full min-w-56 font-data" aria-busy={pending}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.term} value={o.term}>
              <span className="font-data">{o.term}</span>
              <span className="ml-auto pl-4 font-data text-caption text-muted-foreground">
                {o.position === null ? "–" : `#${o.position}`}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
