"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { watchAppAction, type WatchState } from "@/app/(dashboard)/p/actions";

const INPUT_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-brand-500 focus:bg-bg focus:outline-none aria-invalid:border-danger";

export function WatchForm({ subject }: { subject: string }) {
  const [state, action, pending] = useActionState<WatchState, FormData>(watchAppAction, { error: null, added: null });
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="subject" value={subject} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="watch-app">App Store link or ID</label>
        <input
          id="watch-app"
          name="app"
          placeholder="https://apps.apple.com/…/id1513629447"
          className={INPUT_CLASS}
          aria-invalid={state.error ? true : undefined}
          required
        />
        <Button type="submit" variant="secondary" disabled={pending}>Follow</Button>
      </div>
      {state.error && <p role="alert" className="text-small text-danger">{state.error}</p>}
      {state.added && (
        <p role="status" className="text-small text-success">
          Following {state.added} in every country. Its data arrives with the next collection.
        </p>
      )}
    </form>
  );
}
