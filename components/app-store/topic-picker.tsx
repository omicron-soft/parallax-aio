"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Popover } from "@base-ui/react/popover";
import { CheckIcon, ChevronDownIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { setTopicAction } from "@/app/(dashboard)/p/actions";

const clean = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 60);

/**
 * Chooses a topic: the topics already in use, a new one typed in the search field, or
 * none. `onChange` gets the topic or null.
 */
function TopicCombo({ topics, value, onChange, busy, label }: { topics: string[]; value: string | null; onChange: (t: string | null) => void; busy?: boolean; label: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const typed = clean(q);
  const shown = useMemo(() => topics.filter((t) => !typed || t.includes(typed)), [topics, typed]);
  const pick = (t: string | null) => {
    onChange(t);
    setOpen(false);
    setQ("");
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setQ("");
      }}
    >
      <Popover.Trigger
        aria-label={label}
        aria-busy={busy}
        className="inline-flex h-8 w-40 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-2.5 text-small text-text-strong hover:bg-surface-hover focus-visible:border-brand-500 focus-visible:outline-none"
      >
        <span className={cn("truncate", !value && "text-muted-foreground")} title={value ?? undefined}>{value ?? "No topic"}</span>
        <ChevronDownIcon className="shrink-0 text-muted-foreground" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} className="z-50">
          <Popover.Popup
            initialFocus={input}
            className="w-64 rounded-lg border border-border bg-popover p-1 text-small text-popover-foreground shadow-[var(--shadow-3)] outline-none"
          >
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && typed) {
                  e.preventDefault();
                  pick(typed);
                }
              }}
              placeholder="Find or create a topic"
              aria-label="Find or create a topic"
              className="mb-1 h-8 w-full rounded-md border border-input bg-background px-2 text-small text-foreground focus:border-brand-500 focus:outline-none"
            />
            <ul role="listbox" aria-label="Topics" className="max-h-64 overflow-y-auto">
              {typed && !topics.includes(typed) && (
                <li>
                  <button type="button" onClick={() => pick(typed)} className="flex w-full items-center rounded-md px-2 py-1.5 text-left hover:bg-surface-hover">
                    Create “<span className="truncate font-medium text-text-strong">{typed}</span>”
                  </button>
                </li>
              )}
              {shown.map((t) => (
                <li key={t} role="option" aria-selected={t === value}>
                  <button type="button" onClick={() => pick(t)} className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left hover:bg-surface-hover">
                    <span className="truncate">{t}</span>
                    {t === value && <CheckIcon className="shrink-0 text-text-strong" />}
                  </button>
                </li>
              ))}
              {shown.length === 0 && !typed && <li className="px-2 py-1.5 text-muted-foreground">No topics yet: type one.</li>}
              {value && (
                <li className="mt-1 border-t border-border-soft pt-1">
                  <button type="button" onClick={() => pick(null)} className="flex w-full rounded-md px-2 py-1.5 text-left text-muted-foreground hover:bg-surface-hover hover:text-text-strong">
                    No topic
                  </button>
                </li>
              )}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** The topic of one query in the table, saved as soon as it is picked. */
export function TopicPicker({ subject, term, topic, topics }: { subject: string; term: string; topic: string | null; topics: string[] }) {
  const [value, setValue] = useState(topic);
  const [pending, start] = useTransition();
  return (
    <TopicCombo
      label={`Topic of ${term}`}
      topics={topics}
      value={value}
      busy={pending}
      onChange={(t) => {
        setValue(t);
        const form = new FormData();
        form.set("subject", subject);
        form.set("term", term);
        form.set("topic", t ?? "");
        start(() => setTopicAction(form));
      }}
    />
  );
}

/** A topic chosen inside a form: sent as the field `name`. */
export function TopicInput({ name, topics }: { name: string; topics: string[] }) {
  const [value, setValue] = useState<string | null>(null);
  return (
    <>
      <input type="hidden" name={name} value={value ?? ""} />
      <TopicCombo label="Topic, optional" topics={topics} value={value} onChange={setValue} />
    </>
  );
}
