"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { EstimateSettings } from "@/lib/estimate/model";
import { resetEstimateAction, saveEstimateAction, type EstimateState } from "@/app/(dashboard)/settings/estimate-actions";

const INPUT = "h-8 w-full rounded-md border border-input bg-background px-2 text-small font-data text-foreground focus:border-brand-500 focus:outline-none";

function Field({ label, name, value, step = "any", suffix }: { label: string; name: string; value: number; step?: string; suffix?: string }) {
  return (
    <label className="flex flex-col gap-1 text-caption text-muted-foreground">
      {label}
      <span className="flex items-center gap-1.5">
        <input name={name} type="number" step={step} min={0} defaultValue={value} className={INPUT} />
        {suffix && <span className="text-caption text-muted-foreground">{suffix}</span>}
      </span>
    </label>
  );
}

/**
 * The install estimate model: searches from popularity, tap share by position, the
 * rating factor and the install share. Every number shown in the app comes from here.
 */
export function EstimateSection({ settings }: { settings: EstimateSettings }) {
  const [state, action, pending] = useActionState<EstimateState, FormData>(saveEstimateAction, { error: null, saved: false });
  return (
    <div className="panel flex flex-col gap-6 p-5">
      <form action={action} className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-medium text-text-strong">Tap share by position, % of searchers</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-11">
            {settings.tapShare.map((v, i) => <Field key={i} label={`#${i + 1}`} name={`tap${i + 1}`} value={v} />)}
            <Field label="Each after 10" name="tapAfter10" value={settings.tapShareAfter10} />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-medium text-text-strong">Install share after a tap, %</legend>
          <div className="grid max-w-md grid-cols-2 gap-2">
            <Field label="App Store" name="installAppStore" value={settings.installShare["app-store"]} />
            <Field label="Google Play" name="installPlay" value={settings.installShare["google-play"]} />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-medium text-text-strong">Rating factor: stars → factor on taps, linear between rows</legend>
          <div className="grid max-w-md grid-cols-2 gap-x-2 gap-y-1.5">
            <span className="text-caption text-muted-foreground">Stars</span>
            <span className="text-caption text-muted-foreground">Factor</span>
            {[...settings.ratingFactors, { rating: NaN, factor: NaN }].map((p, i) => (
              <div key={i} className="contents">
                <input name="ratingStars" type="number" step="any" min={0} max={5} defaultValue={Number.isNaN(p.rating) ? "" : p.rating} placeholder="add" aria-label={`Stars, row ${i + 1}`} className={INPUT} />
                <input name="ratingFactor" type="number" step="any" min={0} defaultValue={Number.isNaN(p.factor) ? "" : p.factor} aria-label={`Factor, row ${i + 1}`} className={INPUT} />
              </div>
            ))}
          </div>
          <div className="grid max-w-md grid-cols-2 gap-2">
            <Field label="No rating shown" name="unratedFactor" value={settings.unratedFactor} />
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-medium text-text-strong">Searches a day</legend>
          <p className="text-caption text-muted-foreground">
            From the popularity score on a log scale: popularity 5 gives the lowest number, 100 the country&apos;s. Google Play is a multiple of the App Store. &quot;*&quot; is every country without its own row; clear a code to remove a row.
          </p>
          <div className="grid max-w-md grid-cols-2 gap-2">
            <Field label="At popularity 5, every country" name="searchesAt5" value={settings.searchesAt5} />
          </div>
          <div className="grid max-w-xl grid-cols-3 gap-x-2 gap-y-1.5">
            <span className="text-caption text-muted-foreground">Country</span>
            <span className="text-caption text-muted-foreground">App Store at popularity 100</span>
            <span className="text-caption text-muted-foreground">Google Play ×</span>
            {[...settings.countries, { country: "", searchesAt100: NaN, playMultiple: NaN }].map((c, i) => (
              <div key={i} className="contents">
                <input name="countryCode" defaultValue={c.country} placeholder="add, e.g. fr" maxLength={2} aria-label={`Country, row ${i + 1}`} className={INPUT} />
                <input name="countrySearches" type="number" step="any" min={1} defaultValue={Number.isNaN(c.searchesAt100) ? "" : c.searchesAt100} aria-label={`Searches at popularity 100, row ${i + 1}`} className={INPUT} />
                <input name="countryPlay" type="number" step="any" min={0} defaultValue={Number.isNaN(c.playMultiple) ? "" : c.playMultiple} aria-label={`Google Play multiple, row ${i + 1}`} className={INPUT} />
              </div>
            ))}
          </div>
        </fieldset>

        <div className="grid max-w-md grid-cols-2 gap-2">
          <Field label="Range shown: ÷ and × this" name="uncertainty" value={settings.uncertainty} />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save model"}</Button>
          {state.saved && <p role="status" className="text-small text-success">Saved. Estimates use it from now on.</p>}
          {state.error && <p role="alert" className="text-small text-danger">{state.error}</p>}
        </div>
      </form>
      <form action={resetEstimateAction} className="border-t border-border-soft pt-4">
        <Button type="submit" variant="secondary" size="sm">Back to the starting values</Button>
      </form>
    </div>
  );
}
