import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { subjectInfo } from "@/lib/app-store/queries";
import { dismissedIdeas, ideasFromCompetitors, opportunity, topicMatrix, keywordIdeas, researchPending, STOREFRONTS, trackedQueries } from "@/lib/app-store/keywords";
import { ScoreRing } from "@/components/app-store/score";
import { cn } from "@/lib/utils";
import { Page } from "@/components/ui/page";
import { Card, CardHeader } from "@/components/ui/card";
import { Pill } from "@/components/ui/pill";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeaderCell, TableRow } from "@/components/ui/table";
import { StoreNav, countryName, listCountries, type StoreKey } from "@/components/app-store/nav";
import { playQueriesFor, playTopicMatrix } from "@/lib/google-play-search";
import { AddQueryForm, IdeaList, StoreSuggestions } from "@/components/app-store/keyword-tools";
import { TopicPicker } from "@/components/app-store/topic-picker";
import { ImportanceSelect } from "@/components/app-store/importance-select";
import { LevelFilter } from "@/components/app-store/level-filter";
import { LEVELS_COOKIE, parseLevels } from "@/lib/level-filter";
import { cookies } from "next/headers";
import { storeHeader } from "@/lib/store-header";
import { collectionStatus } from "@/lib/app-store/queries";
import { Stat } from "@/components/ui/stat";
import { TopicMatrix } from "@/components/app-store/topic-matrix";
import { Estimated } from "@/components/app-store/estimated";
import { searchesPerDay } from "@/lib/estimate/model";
import { getEstimateSettings } from "@/lib/estimate/settings";
import { ideaAction, removeQueryAction, requestResearchAction, restoreQueryAction } from "@/app/(dashboard)/p/actions";
import { ConfirmAction } from "@/components/ui/confirm-action";
import { formatDay } from "@/lib/format";

type Props = { params: Promise<{ project: string }>; searchParams: Promise<{ country?: string; store?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  return { title: info ? `Keywords · ${info.name}` : "Keywords" };
}

export default async function KeywordsPage({ params, searchParams }: Props) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { project: subject } = await params;
  const info = await subjectInfo(db, subject);
  if (!info) redirect("/projects");
  // Keywords belong to the stores: a project without one has none.
  if (!info.stores.length || !info.countries.length) redirect(`/p/${subject}`);
  const query = await searchParams;
  const country = info.countries.includes(query.country ?? "") ? query.country! : info.countries[0];
  // One list of queries for both stores; the store chosen in the top bar decides the topic view and the way back.
  const store: StoreKey = info.stores.includes(query.store as StoreKey) ? (query.store as StoreKey) : (info.stores[0] ?? "app-store");
  const [appStoreRows, ideas, modelIdeas, pending, dismissed, topics] = await Promise.all([
    trackedQueries(db, subject, country),
    ideasFromCompetitors(db, subject, country),
    keywordIdeas(db, subject, country),
    researchPending(db, subject),
    dismissedIdeas(db, subject, country),
    store === "google-play" ? playTopicMatrix(db, subject, info.countries, info.playPackage) : topicMatrix(db, subject, info.countries),
  ]);
  // With Google Play chosen, difficulty, results and opportunity come from Google Play's own readings; popularity stays the App Store's (Google Play has none).
  const playRows = store === "google-play" ? new Map((await playQueriesFor(db, subject, country, info.playPackage)).map((r) => [r.term, r])) : null;
  const all = playRows
    ? appStoreRows.map((q) => {
        const r = playRows.get(q.term);
        const difficulty = r ? r.difficulty : null;
        return { ...q, results: r ? r.results : null, difficulty, opportunity: opportunity(q.popularity, difficulty, q.importance) };
      })
    : appStoreRows;
  // Topics in use by followed queries: the choices of every topic picker.
  const topicNames = [...new Set(all.filter((q) => q.active && q.topicSet).map((q) => q.topicSet!))].sort();
  const status = await collectionStatus(db, subject, store);
  // Queries of the same topic followed only in other countries: their translations, shown next to each query.
  const mates = (q: (typeof all)[number]) =>
    q.topicSet === null ? [] : all.filter((m) => m.active && m.term !== q.term && m.topic === q.topic && m.countries && !m.countries.includes(country));
  // Only the queries followed in this country, best opportunities first; not scored yet after them, by name.
  const followedHere = (q: (typeof all)[number]) => !q.countries || q.countries.includes(country);
  const active = all
    .filter((q) => q.active && followedHere(q))
    .sort((a, b) => (b.opportunity ?? -1) - (a.opportunity ?? -1) || a.term.localeCompare(b.term));
  const estimate = await getEstimateSettings(db);
  const best = active.find((q) => q.opportunity !== null) ?? null;
  // The query levels chosen in the filter (a cookie), and how many followed queries each level has here.
  const levels = parseLevels((await cookies()).get(LEVELS_COOKIE)?.value);
  const levelCounts = { core: 0, secondary: 0, exploratory: 0 };
  for (const q of active) levelCounts[q.importance]++;
  const elsewhere = all.filter((q) => q.active && !followedHere(q));
  const elsewhereCountries = [...new Set(elsewhere.flatMap((q) => q.countries ?? []))].filter((c) => c !== country);
  const removed = all.filter((q) => !q.active);
  const names = Object.fromEntries(info.countries.map((c) => [c, countryName(c)]));

  return (
    <Page
      toolbar={<StoreNav subject={subject} stores={info.stores} store={store} view="keywords" countries={info.countries} country={country} />}
      header={storeHeader("keywords", store, info.name, status)}
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat compact label="Queries" value={active.length} sub={`in ${countryName(country)}; a new one is read within 10 minutes`} />
        <Stat compact label="Topics" value={topicNames.length || null} sub={topicNames.length ? "Queries grouped by meaning" : "Set one in the Topic field"} />
        <Stat
          compact
          label="Best opportunity"
          value={best ? best.opportunity : null}
          sub={best ? best.term : "After the popularity scores"}
        />
        <Stat compact label="Ideas to review" value={modelIdeas.length + ideas.length} sub="From the language model and competitors' names" />
      </div>

      <Card padded={false}>
        <div className="p-card pb-3">
          <CardHeader
            title="Followed queries"
            actions={<LevelFilter chosen={[...levels]} counts={levelCounts} />}
            description="Best opportunities first; hover a score for how it is made."
          />
        </div>
        <Table label="Followed queries">
          <TableHead>
            <tr>
              <TableHeaderCell>Query and topic</TableHeaderCell>
              <TableHeaderCell>Importance</TableHeaderCell>
              <TableHeaderCell className="text-center" title="Popular, not too hard, weighted by importance (Core 1, Secondary 0.75, Exploratory 0.5)">Opportunity</TableHeaderCell>
              <TableHeaderCell className="text-center" title="How early the App Store's autocomplete offers the query; Google Play has no public score">Popularity</TableHeaderCell>
              <TableHeaderCell className="text-center" title={store === "google-play" ? "The stars of Google Play's first ten and how full its first page (30) is" : "How strong the top 10 are (their rating counts) and how many apps the search returns"}>Difficulty</TableHeaderCell>
              <TableHeaderCell className="hidden 2xl:table-cell">Countries</TableHeaderCell>
              <TableHeaderCell align="right" className="hidden xl:table-cell">Results</TableHeaderCell>
              <TableHeaderCell align="right">≈ Searches a day</TableHeaderCell>
              <TableHeaderCell className="hidden 2xl:table-cell">Added</TableHeaderCell>
              <TableHeaderCell align="right"><span className="sr-only">Actions</span></TableHeaderCell>
            </tr>
          </TableHead>
          <TableBody>
            {active.filter((q) => levels.has(q.importance)).map((q) => (
              <TableRow key={q.term}>
                <TableCell>
                  <Link href={`/p/${subject}/${store}?country=${country}&term=${encodeURIComponent(q.term)}`} className="inline-block font-data text-text-strong hover:underline">{q.term}</Link>
                  {mates(q).length > 0 && (
                    <p
                      className="mt-0.5 text-caption text-muted-foreground"
                      title={mates(q).map((m) => `${m.term} (${m.countries!.map((c) => c.toUpperCase()).join(", ")})`).join("\n")}
                    >
                      +{mates(q).length} in {[...new Set(mates(q).flatMap((m) => m.countries!))].map((c) => c.toUpperCase()).join(", ")}
                    </p>
                  )}
                  <div className="mt-1.5">
                    <TopicPicker subject={subject} term={q.term} topic={q.topicSet} topics={topicNames} />
                  </div>
                </TableCell>
                <TableCell>
                  <ImportanceSelect subject={subject} term={q.term} importance={q.importance} />
                </TableCell>
                <TableCell className="text-center"><ScoreRing value={q.opportunity} kind="opportunity" /></TableCell>
                <TableCell className="text-center"><ScoreRing value={q.popularity} kind="popularity" /></TableCell>
                <TableCell className="text-center"><ScoreRing value={q.difficulty} kind="difficulty" /></TableCell>
                <TableCell className="hidden 2xl:table-cell">
                  {q.countries ? (
                    <span className="flex flex-wrap gap-1">{q.countries.map((c) => <Pill key={c} tone="neutral">{c.toUpperCase()}</Pill>)}</span>
                  ) : (
                    <Pill tone="muted">All</Pill>
                  )}
                </TableCell>
                <TableCell numeric className="hidden xl:table-cell">{q.results !== null && store === "google-play" && q.results >= 30 ? "30+" : q.results ?? <span className="text-muted-foreground">{q.countries && !q.countries.includes(country) ? "not here" : "soon"}</span>}</TableCell>
                <TableCell numeric>
                  <Estimated
                    value={q.popularity !== null ? searchesPerDay(q.popularity, country, "app-store", estimate) : null}
                    title={q.popularity !== null ? `Model: popularity ${q.popularity} of 100 on the country's log scale (Settings → Install estimate).` : "Popularity not scored yet: within the hour."}
                  />
                </TableCell>
                <TableCell className="hidden font-data whitespace-nowrap text-muted-foreground 2xl:table-cell">{formatDay(q.addedAt)}</TableCell>
                <TableCell align="right">
                  <ConfirmAction
                    action={removeQueryAction}
                    fields={{ subject, term: q.term }}
                    trigger="Remove"
                    title={`Remove “${q.term}”?`}
                    confirmLabel="Remove query"
                    consequences={[
                      { label: "Stops", text: `The daily search for it in ${listCountries(q.countries ?? info.countries)}.` },
                      { label: "Stays", text: "Every position collected so far." },
                      { label: "Lost", text: "The days while it is removed: they are never collected, so its history gets a gap." },
                      { label: "Undo", text: "Add again, under Removed queries at the bottom of this page." },
                    ]}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {elsewhere.length > 0 && (
          <TableFooter>
            {elsewhere.length} more {elsewhere.length === 1 ? "query is" : "queries are"} followed only in{" "}
            {elsewhereCountries.map((c, n) => (
              <span key={c}>
                {n > 0 && (n === elsewhereCountries.length - 1 ? " and " : ", ")}
                <Link href={`/p/${subject}/keywords?country=${c}&store=${store}`} className="text-link">{countryName(c)}</Link>
              </span>
            ))}
            .
          </TableFooter>
        )}
      </Card>

      {store === "google-play" ? (
        <TopicMatrix
          store="Google Play"
          cap={30}
          topics={topics}
          countries={info.countries}
          country={country}
          countryHref={(c) => `/p/${subject}/keywords?country=${c}&store=google-play`}
          termHref={(c, term) => `/p/${subject}/google-play?country=${c}&term=${encodeURIComponent(term)}`}
        />
      ) : (
        <TopicMatrix
          store="the App Store"
          cap={200}
          topics={topics}
          countries={info.countries}
          country={country}
          countryHref={(c) => `/p/${subject}/keywords?country=${c}&store=app-store`}
          termHref={(c, term) => `/p/${subject}/app-store?country=${c}&term=${encodeURIComponent(term)}`}
        />
      )}

      <Card>
        <CardHeader title="Add a query" description="Lower case is enough: the App Store does not care about case." />
        <AddQueryForm topics={topicNames} subject={subject} countries={info.countries} names={names} />
      </Card>

      <Card>
        <CardHeader
          title={`Ideas from the language model · ${countryName(country)}`}
          description="Phrases a local language model suggests for this country, each checked against the store before it shows here: whether the autocomplete knows it, how many apps a search returns, who leads. Renewed weekly."
          actions={
            <form action={requestResearchAction}>
              <input type="hidden" name="subject" value={subject} />
              <button type="submit" disabled={Boolean(pending)} className="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-panel px-3 text-small font-medium text-text-strong hover:bg-surface-hover disabled:opacity-60">
                {pending ? "Asked, within 10 minutes" : "Ask again"}
              </button>
            </form>
          }
        />
        {modelIdeas.length === 0 ? (
          <p className="text-small text-muted-foreground">No checked ideas yet. They arrive with the weekly research{pending ? ", requested now" : ""}.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border-soft">
            {modelIdeas.map((i) => (
              <li key={i.term} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0">
                <span className="font-data text-small text-text-strong">{i.term}</span>
                {i.inHints ? <Pill tone="success">In autocomplete</Pill> : <Pill tone="gap">Not in autocomplete</Pill>}
                <span className="text-caption text-muted-foreground">
                  <span className="font-data text-text-strong">{i.results === 200 ? "200+" : i.results}</span> apps · {i.topApps.join(", ")}
                </span>
                <span className="ml-auto flex items-center gap-1.5">
                  {(["dismiss", "add"] as const).map((choice) => (
                    <form key={choice} action={ideaAction}>
                      <input type="hidden" name="subject" value={subject} />
                      <input type="hidden" name="country" value={country} />
                      <input type="hidden" name="term" value={i.term} />
                      <input type="hidden" name="choice" value={choice} />
                      <button
                        type="submit"
                        className={cn(
                          "inline-flex h-8 items-center rounded-md px-3 text-small font-medium",
                          choice === "add" ? "border border-line-strong bg-surface-panel text-text-strong hover:bg-surface-hover" : "text-muted-foreground hover:text-text-strong"
                        )}
                      >
                        {choice === "add" ? `Add for ${country.toUpperCase()}` : "Dismiss"}
                      </button>
                    </form>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader
            title={`App Store suggestions · ${countryName(country)}`}
            description="What the store's search box suggests to people typing these letters. Check shows how crowded a query is before you add it."
          />
          {STOREFRONTS[country] ? (
            <StoreSuggestions subject={subject} country={country} tracked={all.map((q) => q.term)} />
          ) : (
            <p className="text-small text-muted-foreground">Suggestions are not set up for this country yet.</p>
          )}
        </Card>
        <Card>
          <CardHeader
            title="Words competitors use"
            description={`In the names of apps in the top 10 of our queries in ${countryName(country)}, shared by at least two apps and not followed yet.`}
          />
          <IdeaList subject={subject} country={country} ideas={ideas.map((i) => ({ term: i.term, note: `${i.apps} apps` }))} />
        </Card>
      </div>

      {(removed.length > 0 || dismissed.length > 0) && (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {removed.length > 0 && (
            <Card>
              <CardHeader title="Removed queries" description="Not collected any more; their history is kept. Add one again to resume within 10 minutes." />
              <ul className="flex flex-col divide-y divide-border-soft">
                {removed.map((q) => (
                  <li key={q.term} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0 flex-1 truncate font-data text-small text-text-strong">{q.term}</span>
                    <span className="text-caption text-muted-foreground">{q.countries ? q.countries.map((c) => c.toUpperCase()).join(" ") : "All"}</span>
                    <form action={restoreQueryAction}>
                      <input type="hidden" name="subject" value={subject} />
                      <input type="hidden" name="term" value={q.term} />
                      <button type="submit" className="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-panel px-3 text-small font-medium text-text-strong hover:bg-surface-hover">
                        Add again
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {dismissed.length > 0 && (
            <Card>
              <CardHeader title={`Dismissed ideas · ${countryName(country)}`} description="Ideas you dismissed here. Bring one back to see it among the ideas again." />
              <ul className="flex flex-col divide-y divide-border-soft">
                {dismissed.map((term) => (
                  <li key={term} className="flex items-center gap-3 py-2 first:pt-0 last:pb-0">
                    <span className="min-w-0 flex-1 truncate font-data text-small text-muted-foreground">{term}</span>
                    <form action={ideaAction}>
                      <input type="hidden" name="subject" value={subject} />
                      <input type="hidden" name="country" value={country} />
                      <input type="hidden" name="term" value={term} />
                      <input type="hidden" name="choice" value="restore" />
                      <button type="submit" className="text-small text-link">Bring back</button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </Page>
  );
}
