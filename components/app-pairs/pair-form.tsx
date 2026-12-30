"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { linkPairAction, type PairState } from "@/app/(dashboard)/p/actions";

/** "Same app": confirms a suggestion, or pairs with a pasted link of the other store. */
export function PairForm({
  subject,
  side,
  appStoreId,
  playPackage,
  label = "Same app",
  manual = false,
}: {
  subject: string;
  side: "app-store" | "google-play";
  appStoreId?: string;
  playPackage?: string;
  label?: string;
  manual?: boolean;
}) {
  const [state, action, pending] = useActionState<PairState, FormData>(linkPairAction, { error: null });
  const other = side === "app-store" ? "Google Play" : "App Store";
  return (
    <form action={action} className={manual ? "flex flex-col gap-2" : "inline-flex"}>
      <input type="hidden" name="subject" value={subject} />
      <input type="hidden" name="side" value={side} />
      {appStoreId && <input type="hidden" name="appStoreId" value={appStoreId} />}
      {playPackage && <input type="hidden" name="playPackage" value={playPackage} />}
      {manual ? (
        <>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor={`pair-${side}`} className="sr-only">{other} link</label>
            <input
              id={`pair-${side}`}
              name="input"
              required
              placeholder={side === "app-store" ? "Google Play link or package, e.g. com.example.app" : "App Store link or ID, e.g. id1234567890"}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-brand-500 focus:outline-none"
              aria-invalid={state.error ? true : undefined}
            />
            <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Pairing…" : "Pair"}</Button>
          </div>
          {state.error && <p role="alert" className="text-small text-danger">{state.error}</p>}
        </>
      ) : (
        <Button type="submit" size="sm" variant="secondary" disabled={pending}>{pending ? "Pairing…" : label}</Button>
      )}
    </form>
  );
}
