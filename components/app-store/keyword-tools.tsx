"use client";

import { useActionState, useState, useTransition } from "react";
import { TopicInput } from "@/components/app-store/topic-picker";
import { Button } from "@/components/ui/button";
import {
  addQueryAction,
  checkTermAction,
  hintsAction,
  type HintsState,
  type QueryState,
} from "@/app/(dashboard)/p/actions";

const INPUT_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-brand-500 focus:bg-bg focus:outline-none aria-invalid:border-danger";

/** Free text query, for every country or the ticked ones. */
export function AddQueryForm({ subject, countries, names, topics = [] }: { subject: string; countries: string[]; names: Record<string, string>; topics?: string[] }) {
  const [state, action, pending] = useActionState<QueryState, FormData>(addQueryAction, { error: null, added: null });
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="subject" value={subject} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="add-term" className="sr-only">Query</label>
        <input id="add-term" name="term" placeholder="e.g. budget planner" className={INPUT_CLASS} aria-invalid={state.error ? true : undefined} required />
        <TopicInput name="topic" topics={topics} />
        <Button type="submit" disabled={pending}>Add query</Button>
      </div>
      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 text-small">
        <legend className="mb-1 text-caption text-muted-foreground">Countries (none ticked: all of them)</legend>
        {countries.map((c) => (
          <label key={c} className="inline-flex items-center gap-1.5">
            <input type="checkbox" name="countries" value={c} className="size-4 accent-brand-500" /> {names[c]}
          </label>
        ))}
      </fieldset>
      {state.error && <p role="alert" className="text-small text-danger">{state.error}</p>}
      {state.added && <p role="status" className="text-small text-success">Added “{state.added}”. Its first positions arrive within 10 minutes.</p>}
    </form>
  );
}

/** One idea with a crowding check and an Add button. */
function Idea({ subject, country, term, note }: { subject: string; country: string; term: string; note?: string }) {
  const [check, setCheck] = useState<Awaited<ReturnType<typeof checkTermAction>> | null>(null);
  const [checking, startCheck] = useTransition();
  const [state, add, adding] = useActionState<QueryState, FormData>(addQueryAction, { error: null, added: null });
  return (
    <li className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-data text-small text-text-strong">{term}</span>
        {note && <span className="text-caption text-muted-foreground">{note}</span>}
        <span className="ml-auto flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={checking}
            onClick={() => startCheck(async () => setCheck(await checkTermAction(subject, term, country)))}
          >
            {checking ? "Checking…" : "Check"}
          </Button>
          <form action={add}>
            <input type="hidden" name="subject" value={subject} />
            <input type="hidden" name="term" value={term} />
            <Button type="submit" size="sm" variant="secondary" disabled={adding || Boolean(state.added)}>
              {state.added ? "Added" : "Add"}
            </Button>
          </form>
        </span>
      </div>
      {check && "error" in check && <p className="text-caption text-danger">{check.error}</p>}
      {check && !("error" in check) && (
        <p className="text-caption text-muted-foreground">
          <span className="font-data text-text-strong">{check.results === 200 ? "200+" : check.results}</span> apps ·{" "}
          {check.top.filter(Boolean).join(", ") || "no results"}
        </p>
      )}
    </li>
  );
}

export function IdeaList({ subject, country, ideas }: { subject: string; country: string; ideas: { term: string; note?: string }[] }) {
  if (!ideas.length) return <p className="text-small text-muted-foreground">No ideas yet.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border-soft">
      {ideas.map((i) => (
        <Idea key={i.term} subject={subject} country={country} term={i.term} note={i.note} />
      ))}
    </ul>
  );
}

/** The App Store's autocomplete for a seed, in the chosen country. */
export function StoreSuggestions({ subject, country, tracked }: { subject: string; country: string; tracked: string[] }) {
  const [state, action, pending] = useActionState<HintsState, FormData>(hintsAction, { error: null, seed: null, hints: [] });
  const fresh = state.hints.filter((h) => !tracked.includes(h));
  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-col gap-2 sm:flex-row">
        <input type="hidden" name="subject" value={subject} />
        <input type="hidden" name="country" value={country} />
        <label htmlFor="seed" className="sr-only">A few letters or a word</label>
        <input id="seed" name="seed" placeholder="A word or its first letters, e.g. divid" className={INPUT_CLASS} required />
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Asking…" : "Suggest"}</Button>
      </form>
      {state.error && <p role="alert" className="text-small text-danger">{state.error}</p>}
      {state.seed && !state.error && (
        <>
          <p className="text-caption text-muted-foreground">
            {state.hints.length} suggestions for “{state.seed}”{fresh.length < state.hints.length ? `, ${state.hints.length - fresh.length} already followed` : ""}.
          </p>
          <IdeaList subject={subject} country={country} ideas={fresh.map((term) => ({ term }))} />
        </>
      )}
    </div>
  );
}
