"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { followPlayAction, type PlayFollowState } from "@/app/(dashboard)/p/actions";

const INPUT_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-brand-500 focus:bg-bg focus:outline-none aria-invalid:border-danger";

export function PlayFollowForm({ subject }: { subject: string }) {
  const [state, action, pending] = useActionState<PlayFollowState, FormData>(followPlayAction, { error: null, added: null });
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="subject" value={subject} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="sr-only" htmlFor="play-app">Google Play link or package</label>
        <input id="play-app" name="app" placeholder="com.example.app" className={INPUT_CLASS} aria-invalid={state.error ? true : undefined} required />
        <Button type="submit" variant="secondary" disabled={pending}>Follow</Button>
      </div>
      {state.error && <p role="alert" className="text-small text-danger">{state.error}</p>}
      {state.added && <p role="status" className="text-small text-success">Following {state.added} in every country. Its page is read at the next daily collection.</p>}
    </form>
  );
}
