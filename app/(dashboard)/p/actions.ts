"use server";

import { revalidatePath } from "next/cache";
import { linkPair, unlinkPair } from "@/lib/app-pairs";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { subjectInfo } from "@/lib/app-store/queries";
import { parseAppId, unwatchApp, watchApp } from "@/lib/app-store/competitors";
import { followPlayApp, parsePackage, unfollowPlayApp } from "@/lib/google-play";
import { cleanCountries, createProject, getProject, updateProject, validate, type ProjectSettings } from "@/lib/projects";
import { addQuery, appStoreHints, checkTerm, IMPORTANCE, markIdea, normaliseTerm, removeQuery, requestResearch, restoreQuery, normaliseTopic, setTopic, setImportance, type Importance, type TermCheck } from "@/lib/app-store/keywords";

async function subjectCountries(subject: string): Promise<string[]> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const info = await subjectInfo(db, subject);
  if (!info) redirect("/projects");
  return info.countries;
}

export type WatchState = { error: string | null; added: string | null };

/** Adds an app by App Store URL or ID to every country of the product. The next collection fills in its data. */
export async function watchAppAction(_prev: WatchState, form: FormData): Promise<WatchState> {
  const subject = String(form.get("subject") ?? "");
  const countries = await subjectCountries(subject);
  const appId = parseAppId(String(form.get("app") ?? ""));
  if (!appId) return { error: "Paste an App Store link (…/id123456789) or the number alone.", added: null };
  await watchApp(db, subject, countries, appId);
  revalidatePath(`/p/${subject}/app-store/competitors`);
  return { error: null, added: appId };
}

export async function unwatchAppAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  const countries = await subjectCountries(subject);
  const country = String(form.get("country") ?? "");
  const appId = parseAppId(String(form.get("appId") ?? ""));
  if (!countries.includes(country) || !appId) return;
  await unwatchApp(db, subject, country, appId);
  revalidatePath(`/p/${subject}/app-store/competitors`);
}

export async function rewatchAppAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  const countries = await subjectCountries(subject);
  const country = String(form.get("country") ?? "");
  const appId = parseAppId(String(form.get("appId") ?? ""));
  if (!countries.includes(country) || !appId) return;
  await watchApp(db, subject, [country], appId);
  revalidatePath(`/p/${subject}/app-store/app/${appId}`);
  revalidatePath(`/p/${subject}/app-store/competitors`);
}

// ============ Keywords ============


export type QueryState = { error: string | null; added: string | null };

/** Adds a query; the collector reads it within 10 minutes. No country ticked: every country of the product. */
export async function addQueryAction(_prev: QueryState, form: FormData): Promise<QueryState> {
  const subject = String(form.get("subject") ?? "");
  const allowed = await subjectCountries(subject);
  const term = normaliseTerm(String(form.get("term") ?? ""));
  if (!term) return { error: "A query needs 2 to 100 characters.", added: null };
  const countries = form.getAll("countries").map(String).filter((c) => allowed.includes(c));
  await addQuery(db, subject, term, countries.length === allowed.length ? null : countries);
  const topic = normaliseTopic(String(form.get("topic") ?? ""));
  if (topic) await setTopic(db, subject, term, topic);
  revalidatePath(`/p/${subject}/keywords`);
  return { error: null, added: term };
}

export async function removeQueryAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  await subjectCountries(subject);
  const term = normaliseTerm(String(form.get("term") ?? ""));
  if (!term) return;
  await removeQuery(db, subject, term);
  revalidatePath(`/p/${subject}/keywords`);
}

export type HintsState = { error: string | null; seed: string | null; hints: string[] };

/** The App Store's own autocomplete for a few letters, in one country. Asked only when someone presses the button. */
export async function hintsAction(_prev: HintsState, form: FormData): Promise<HintsState> {
  const subject = String(form.get("subject") ?? "");
  const countries = await subjectCountries(subject);
  const country = String(form.get("country") ?? "");
  const seed = normaliseTerm(String(form.get("seed") ?? ""));
  if (!seed || !countries.includes(country)) return { error: "Type at least 2 letters.", seed: null, hints: [] };
  try {
    return { error: null, seed, hints: await appStoreHints(seed, country) };
  } catch (error) {
    console.error("App Store hints failed:", error instanceof Error ? error.message : error);
    return { error: "The App Store did not answer. Try again in a minute.", seed, hints: [] };
  }
}

/** How crowded a query is in one country, before adding it. */
export async function checkTermAction(subject: string, term: string, country: string): Promise<TermCheck | { error: string }> {
  const countries = await subjectCountries(subject);
  const clean = normaliseTerm(term);
  if (!clean || !countries.includes(country)) return { error: "Unknown query or country." };
  try {
    return await checkTerm(clean, country);
  } catch {
    return { error: "The App Store did not answer." };
  }
}

// ============ Projects ============


export type ProjectState = { error: string | null; saved: boolean };

function readSettings(form: FormData): ProjectSettings {
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const on = (k: string) => form.get(k) === "on";
  const appStoreLink = text("appStoreId");
  const playLink = text("playPackage");
  return {
    name: text("name"),
    countries: cleanCountries(text("countries").split(/[\s,;]+/)),
    web: on("web"),
    mobile: on("mobile"),
    appStore: on("appStore"),
    googlePlay: on("googlePlay"),
    appStoreId: appStoreLink ? (parseAppId(appStoreLink) ?? appStoreLink) : null,
    // A Play link (…?id=com.example.app) or the package name alone.
    playPackage: playLink ? (playLink.match(/[?&]id=([\w.]+)/)?.[1] ?? playLink) : null,
    siteIds: form.getAll("siteIds").map(String),
    autoCompetitors: Number.parseInt(text("autoCompetitors") || "10", 10),
  };
}

async function signedIn(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
}

export async function createProjectAction(_prev: ProjectState, form: FormData): Promise<ProjectState> {
  await signedIn();
  const settings = readSettings(form);
  const error = validate(settings);
  if (error) return { error, saved: false };
  const id = await createProject(db, settings);
  revalidatePath("/", "layout");
  redirect(`/p/${id}`);
}

export async function updateProjectAction(_prev: ProjectState, form: FormData): Promise<ProjectState> {
  await signedIn();
  const id = String(form.get("id") ?? "");
  if (!(await getProject(db, id))) return { error: "This project no longer exists.", saved: false };
  const settings = readSettings(form);
  const error = validate(settings);
  if (error) return { error, saved: false };
  await updateProject(db, id, settings);
  revalidatePath("/", "layout");
  return { error: null, saved: true };
}

// ============ Google Play ============


async function playProject(subject: string) {
  await signedIn();
  const project = await getProject(db, subject);
  if (!project) redirect("/projects");
  return project;
}

export type PlayFollowState = { error: string | null; added: string | null };

/** Follows a Google Play app in every country of the project; its page is read at the next daily collection. */
export async function followPlayAction(_prev: PlayFollowState, form: FormData): Promise<PlayFollowState> {
  const project = await playProject(String(form.get("subject") ?? ""));
  const pkg = parsePackage(String(form.get("app") ?? ""));
  if (!pkg) return { error: "Paste a Google Play link (…/details?id=com.example.app) or the package name.", added: null };
  await followPlayApp(db, project.id, project.countries, pkg);
  revalidatePath(`/p/${project.id}/google-play`, "layout");
  return { error: null, added: pkg };
}

export async function unfollowPlayAction(form: FormData): Promise<void> {
  const project = await playProject(String(form.get("subject") ?? ""));
  const country = String(form.get("country") ?? "");
  const pkg = parsePackage(String(form.get("package") ?? ""));
  if (!pkg || !project.countries.includes(country)) return;
  await unfollowPlayApp(db, project.id, country, pkg);
  revalidatePath(`/p/${project.id}/google-play`, "layout");
}

// ============ Keyword research ============

export async function setImportanceAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  await subjectCountries(subject);
  const term = normaliseTerm(String(form.get("term") ?? ""));
  const importance = String(form.get("importance") ?? "") as Importance;
  if (!term || !IMPORTANCE.includes(importance)) return;
  await setImportance(db, subject, term, importance);
  revalidatePath(`/p/${subject}/keywords`);
}

export async function requestResearchAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  await subjectCountries(subject);
  await requestResearch(db, subject);
  revalidatePath(`/p/${subject}/keywords`);
}

/** Adds an idea as a query in its country and marks it, or dismisses it. */
/** Puts a query into a topic; an empty field makes it its own topic again. */
export async function setTopicAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  await subjectCountries(subject);
  const term = normaliseTerm(String(form.get("term") ?? ""));
  if (!term) return;
  await setTopic(db, subject, term, normaliseTopic(String(form.get("topic") ?? "")));
  revalidatePath(`/p/${subject}/keywords`);
}

/** Collects a removed query again, in the countries it had. */
export async function restoreQueryAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  const term = normaliseTerm(String(form.get("term") ?? ""));
  if (!term || !(await subjectCountries(subject)).length) return;
  await restoreQuery(db, subject, term);
  revalidatePath(`/p/${subject}/keywords`);
  revalidatePath(`/p/${subject}/app-store`);
}

export async function ideaAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  const countries = await subjectCountries(subject);
  const country = String(form.get("country") ?? "");
  const term = normaliseTerm(String(form.get("term") ?? ""));
  const choice = String(form.get("choice") ?? "");
  if (!term || !countries.includes(country)) return;
  if (choice === "add") {
    await addQuery(db, subject, term, [country]);
    await markIdea(db, subject, country, term, "added");
  } else if (choice === "restore") {
    await markIdea(db, subject, country, term, "new");
  } else {
    await markIdea(db, subject, country, term, "dismissed");
  }
  revalidatePath(`/p/${subject}/keywords`);
}

export async function refollowPlayAction(form: FormData): Promise<void> {
  const project = await playProject(String(form.get("subject") ?? ""));
  const country = String(form.get("country") ?? "");
  const pkg = parsePackage(String(form.get("package") ?? ""));
  if (!pkg || !project.countries.includes(country)) return;
  await followPlayApp(db, project.id, [country], pkg);
  revalidatePath(`/p/${project.id}/google-play`, "layout");
}

// ============ One app in two stores ============

export type PairState = { error: string | null };

/** Pairs an App Store app with a Google Play app: from a suggestion, or from a pasted link of the other store. */
export async function linkPairAction(_prev: PairState, form: FormData): Promise<PairState> {
  const subject = String(form.get("subject") ?? "");
  await subjectCountries(subject);
  const side = String(form.get("side") ?? "");
  const input = String(form.get("input") ?? "");
  const appStoreId = side === "google-play" ? parseAppId(input || String(form.get("appStoreId") ?? "")) : parseAppId(String(form.get("appStoreId") ?? ""));
  const playPackage = side === "app-store" ? parsePackage(input || String(form.get("playPackage") ?? "")) : parsePackage(String(form.get("playPackage") ?? ""));
  if (!appStoreId) return { error: "Paste an App Store link (…/id1234567890) or the number." };
  if (!playPackage) return { error: "Paste a Google Play link (…/details?id=com.example.app) or the package name." };
  await linkPair(db, subject, appStoreId, playPackage);
  revalidatePath(`/p/${subject}`, "layout");
  return { error: null };
}

/** The two listings are not the same app after all. */
export async function unlinkPairAction(form: FormData): Promise<void> {
  const subject = String(form.get("subject") ?? "");
  await subjectCountries(subject);
  const appStoreId = parseAppId(String(form.get("appStoreId") ?? ""));
  if (!appStoreId) return;
  await unlinkPair(db, subject, appStoreId);
  revalidatePath(`/p/${subject}`, "layout");
}
