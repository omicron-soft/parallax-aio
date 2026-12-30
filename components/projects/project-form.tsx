"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Flag } from "@/components/projects/flag";
import type { ProjectState } from "@/app/(dashboard)/p/actions";

const INPUT_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:border-brand-500 focus:bg-bg focus:outline-none aria-invalid:border-danger";

export type ProjectFormValues = {
  id?: string;
  name: string;
  countries: string[];
  web: boolean;
  mobile: boolean;
  appStore: boolean;
  googlePlay: boolean;
  appStoreId: string;
  playPackage: string;
  siteIds: string[];
  autoCompetitors: number;
};

function Check({ name, label, hint, checked, onChange }: { name: string; label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-panel px-3 py-2.5 has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
      <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-brand-500" />
      <span className="flex flex-col">
        <span className="text-small font-medium text-text-strong">{label}</span>
        {hint && <span className="text-caption text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

/** Create or edit a project. Countries: ticked ones first, in the order shown, then any other codes typed in. */
export function ProjectForm({
  action,
  values,
  sites,
  countryNames,
  submitLabel,
}: {
  action: (prev: ProjectState, form: FormData) => Promise<ProjectState>;
  values: ProjectFormValues;
  sites: { id: string; domain: string }[];
  countryNames: Record<string, string>;
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState<ProjectState, FormData>(action, { error: null, saved: false });
  const [web, setWeb] = useState(values.web);
  const [mobile, setMobile] = useState(values.mobile);
  const [appStore, setAppStore] = useState(values.appStore);
  const [googlePlay, setGooglePlay] = useState(values.googlePlay);
  const [countries, setCountries] = useState<string[]>(values.countries);
  const [extra, setExtra] = useState("");
  const offered = [...new Set([...values.countries, ...Object.keys(countryNames)])];
  const toggle = (c: string) => setCountries((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <input type="hidden" name="countries" value={[...countries, ...extra.split(/[\s,;]+/)].join(" ")} />
      {/* A section switched off keeps its values, so ticking it again does not lose them. */}
      {!web && values.siteIds.map((id) => <input key={id} type="hidden" name="siteIds" value={id} />)}
      {!(mobile && appStore) && <input type="hidden" name="appStoreId" value={values.appStoreId} />}
      {!(mobile && googlePlay) && <input type="hidden" name="playPackage" value={values.playPackage} />}
      {!(mobile && appStore) && <input type="hidden" name="autoCompetitors" value={values.autoCompetitors} />}

      <section className="flex flex-col gap-2">
        <label htmlFor="project-name" className="text-small font-medium text-text-strong">Name</label>
        <input id="project-name" name="name" defaultValue={values.name} required className={INPUT_CLASS} />
      </section>

      <section className="flex flex-col gap-2">
        <p className="text-small font-medium text-text-strong">Channels</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Check name="web" label="Web" hint="Websites: Search Console, crawl, Core Web Vitals" checked={web} onChange={setWeb} />
          <Check name="mobile" label="Mobile" hint="Apps in the stores: positions, competitors, reviews" checked={mobile} onChange={setMobile} />
        </div>
      </section>

      {web && (
        <section className="flex flex-col gap-2">
          <p className="text-small font-medium text-text-strong">Sites of this project</p>
          {sites.length === 0 ? (
            <p className="text-small text-muted-foreground">No sites yet. Add one under All sites, then tick it here.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {sites.map((s) => (
                <label key={s.id} className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-surface-panel px-2.5 py-1.5 text-small has-[:checked]:border-brand-500 has-[:checked]:bg-brand-50">
                  <input type="checkbox" name="siteIds" value={s.id} defaultChecked={values.siteIds.includes(s.id)} className="size-4 accent-brand-500" />
                  <span className="font-data">{s.domain}</span>
                </label>
              ))}
            </div>
          )}
        </section>
      )}

      {mobile && (
        <>
          <section className="flex flex-col gap-2">
            <p className="text-small font-medium text-text-strong">Stores</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Check name="appStore" label="App Store" hint="Search positions, competitors, versions, reviews" checked={appStore} onChange={setAppStore} />
              <Check name="googlePlay" label="Google Play" hint="Search positions and competitors' store pages" checked={googlePlay} onChange={setGooglePlay} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {appStore && (
                <label className="flex flex-col gap-1 text-small">
                  <span className="text-muted-foreground">Our app in the App Store: link or ID (optional)</span>
                  <input name="appStoreId" defaultValue={values.appStoreId} placeholder="https://apps.apple.com/…/id123456789" className={INPUT_CLASS} />
                </label>
              )}
              {googlePlay && (
                <label className="flex flex-col gap-1 text-small">
                  <span className="text-muted-foreground">Our app in Google Play: link or package (optional)</span>
                  <input name="playPackage" defaultValue={values.playPackage} placeholder="com.example.app" className={INPUT_CLASS} />
                </label>
              )}
            </div>
          </section>

          <section className="flex flex-col gap-2">
            <p className="text-small font-medium text-text-strong">Countries</p>
            <p className="text-caption text-muted-foreground">The first one ticked opens by default. {countries.length} chosen.</p>
            <div className="flex flex-wrap gap-1.5">
              {offered.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => toggle(c)}
                  aria-pressed={countries.includes(c)}
                  title={countryNames[c] ?? c.toUpperCase()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-panel px-2 py-1 text-small aria-pressed:border-brand-500 aria-pressed:bg-brand-50 aria-pressed:font-medium"
                >
                  <Flag code={c} size={12} />
                  <span className="font-data">{c.toUpperCase()}</span>
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-small sm:max-w-sm">
              <span className="text-muted-foreground">Other countries: two-letter codes</span>
              <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="e.g. lt lv ee" className={INPUT_CLASS} />
            </label>
          </section>

          {appStore && (
            <section className="flex flex-col gap-1 text-small sm:max-w-sm">
              <label htmlFor="auto-competitors" className="font-medium text-text-strong">Competitors followed automatically per country</label>
              <input id="auto-competitors" name="autoCompetitors" type="number" min={0} max={50} defaultValue={values.autoCompetitors} className={INPUT_CLASS} />
              <span className="text-caption text-muted-foreground">The apps most often in the top 10 of the project&apos;s queries. Apps added by hand come on top.</span>
            </section>
          )}
        </>
      )}

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>{submitLabel}</Button>
        {state.error && <p role="alert" className="text-small text-danger">{state.error}</p>}
        {state.saved && <p role="status" className="text-small text-success">Saved.</p>}
      </div>
    </form>
  );
}
