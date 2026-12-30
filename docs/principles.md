# Principles

What Parallax holds to, at three levels. They are listed from the most general to the most specific, and a more specific line wins over a general one.

| Level | What it covers | Where | Strength |
|---|---|---|---|
| 1. General engineering | How to shape any code: keep it simple, share by two consumers, a functional core, contracts first, layout by domain | The factory's `engineering-principles` skill (Rational Trains), or any equivalent you follow | Advice |
| 2. Parallax engineering | How code is shaped here: the stack, the layers, the database, the collector, tests, upstream | [Engineering recommendations](#engineering-recommendations) below, and [the design system](design/system.md) for the interface | Advice; the design system's guards are tests |
| 3. Product | What Parallax is and how it behaves for the people who use it | [Product principles](#product-principles) below | Binding |

**Product principles** bind. Each is a decision of the owner with its date, or a rule the product already keeps. A change to one is a question to the owner, never a side effect of a change. **Engineering recommendations** advise: a change may depart from one and says why in its plan. **(proposal)** marks a line the owner has not confirmed yet. [Product](product.md) says what Parallax is for and what it does today.

## Product principles

### What Parallax is

- **One app for the marketing of all your products.** A project is one product, with its App Store app, its Google Play package, its countries, its keywords and its websites. One install serves every project (owner, 2026-12-28).
- **The web side builds on crawlseo, kept close to it.** Parallax builds on crawlseo (MIT) for Search Console, crawling and Core Web Vitals. It does not use Grafana and does not start from nothing. Upstream changes stay mergeable, and upstream's design system stays (owner, 2026-12-28).
- **Store intelligence for your own products, not a data business.** Parallax does for a few products of your own what commercial store-intelligence tools do: positions, competitors, keywords, estimates. It does not resell data and is not built to scrape at scale (owner, 2026-12-29).
- **Open source, no install inside the code.** Nothing of one install lives in code, docs or fixtures: no hosts, addresses, people, products or queries. Settings come from the environment or from the app's own settings. Test data uses made-up names (owner, 2026-12-29).
- **Public copy refreshed at every release.** The public repository holds each release's tree, without the working history (owner, 2026-12-30).
- **Sign-in through your own identity provider.** Any OpenID Connect provider signs people in. Google is connected only to read Search Console and is never a sign-in (owner, 2026-12-28).

### Data and how it is collected

- **Your data stays on your server.** Parallax sends no usage statistics. Every outside host it contacts is listed in `outbound-hosts.json` and in the README.
- **Public sources first.** App Store positions come from Apple's public Search API. Google Play app data comes from the public store pages of the apps you follow.
- **Google Play search is the operator's choice, made in the open.** Google Play's robots.txt disallows its search pages and Google's terms forbid automated access to them. Parallax reads them only when the operator turns it on. It reads them the way a person would: a real browser, signed out, with its honest user agent, an uneven pause of 8 to 20 seconds, once a day per keyword and country. Code never solves, skips or works around a captcha or a block; a block stops Play search until the next day. A person may enter a captcha by hand in their own browser (owner, 2026-12-29).
- **Little personal data.** Reviewers' names are kept only as a salted hash.
- **Estimates are labelled, and you can tune them.** Installs and traffic per keyword are a model, shown as estimates. The model's parameters, such as the share of each position and the effect of the rating, are app settings, not constants: a top-1 app rated 3 stars gets less than a top-1 app rated 4.7 (owner, 2026-12-29).
- **Figures are computed when you look.** Totals, shares, rings and trends are computed from the collected readings at request time, so a settings change shows at once (owner, 2026-12-29).
- **Fresh within ten minutes, complete once a day.** A new keyword or a newly followed app is collected within ten minutes. Positions, competitors and reviews are read once a day, and research runs weekly.

### Keywords

- **One meaning, one keyword.** Translations of the same phrase are one keyword in several languages, not several keywords. Counts leave translations out, because language and regional versions of the product will carry them (owner, 2026-12-29).
- **Core and exploratory.** Core keywords describe what the product is. Exploratory keywords are being tested. A keyword moves between the two by hand (owner, 2026-12-29).
- **Stay close to the product.** A topic the product touches only on the side is not a core keyword, even when it brings searches (owner, 2026-12-29).
- **One list for both stores.** A project's keywords are shared by the App Store and Google Play. The store decides only where they are looked up.

### Interface

- **Switching moves nothing.** Changing the store, the view or the country keeps the header, the tiles, the table and its column widths in place, pixel for pixel. The page does not jump (owner, 2026-12-29).
- **Both stores look the same.** The App Store and Google Play share one navigation, the same tiles, the same tables and the same column widths. The store switch comes first and looks like the country switch (owner, 2026-12-29).
- **Fits at 1200 pixels.** No table scrolls sideways at a window width of 1200 px. Content uses the full width, with margins of at most 40 px (owner, 2026-12-29).
- **Calm motion.** Moving between pages fades. There is no motion when the system asks for reduced motion (owner, 2026-12-29).
- **An app is its icon and a short name.** Wherever an app appears, it shows its icon and a name cut at about 15 characters, with the full name on hover. Hovering one app highlights it everywhere on the page (owner, 2026-12-29).
- **Tables first, charts second.** The numbers come in tables, and charts follow. Long tables show the first 30 rows and the rest on request (owner, 2026-12-29).
- **Shares as rings.** A share of a whole is a coloured ring with the number inside (owner, 2026-12-29).
- **Nothing irreversible by accident.** Removing or any other action that cannot be undone asks for confirmation and says exactly what will happen (owner, 2026-12-29).
- **Choose, don't type.** When the options are known, Parallax offers a list to choose from (owner, 2026-12-29).
- **Stay in Parallax.** Clicking an app opens its card in Parallax. The store page is one link away on that card (owner, 2026-12-29).
- **Light and dark, desktop and phone.** Both themes and narrow screens are supported (owner, 2026-12-28).

### Limits stated honestly

The app and its documents say plainly what Parallax does not know.

- **Estimates are not measurements.** Installs and traffic per keyword come from a model and the settings you give it. Only the store consoles know the real numbers.
- **Positions are one view of the store.** They are what a signed-out visitor sees from the collector's network, in each chosen country. A person who is signed in may see a different order.
- **Google Play search can stop.** Google can block it at any time, and it runs only where a Chromium is installed.
- **History starts at the first collection.** Parallax shows no position from before it began to collect.

## Engineering recommendations

The general recommendations are the factory's `engineering-principles` skill, for those who use Rational Trains. Without it, the ones that matter most here are: keep it simple, share a concept once a second consumer needs it, a functional core inside an imperative shell, and layout by domain. A line below wins over a general one.

### Layout and layers

- **By domain.** Each store's logic is in its own module (`lib/app-store`, `lib/google-play*`). The model has `lib/estimate`, projects `lib/projects.ts` and pairs `lib/app-pairs.ts`. Screens are under `app/(dashboard)/p/[project]` and components under `components/<domain>`.
- **Pure decisions, thin pages.** Estimates, difficulty, visibility and matching are pure functions in `lib`, tested without mocks. A page reads, calls them and renders.
- **Server components by default.** A component is a client component only when it needs interaction. A constant exported from a `"use client"` module turns into a client reference on the server, so shared constants live in plain modules. A `"use server"` module exports only async functions.
- **Parallax beside upstream.** Parallax's features live in its own folders. Changes to upstream files stay small, so merging upstream stays cheap. Merge upstream regularly and run the tests.

### Data

- **Two schemas, two owners.** The app's tables are in schema `public`, through Prisma migrations, and `DATABASE_URL` always carries `?schema=public`. The collector's tables are in schema `parallax`, owned by `collectors/app-store/src/schema.sql`. That file is idempotent and runs at app start and at every collector run.
- **Settings in two places.** Install-level settings come from the environment (`.env.example` lists each one). Tunable product settings, such as the estimate model, live in the app's settings table and its settings screens.
- **Every outside host is declared.** A new host goes into `outbound-hosts.json` and the README's data table in the same change. Store icons come through the app's icon proxy, so browsers never call the stores.

### The collector

- **A separate package.** `collectors/app-store` is plain Node (ESM) with its own `node:test` suite, and imports nothing from the app.
- **Polite and resumable.** Requests are throttled, and finished work is recorded in `collector_run`, so an extra run costs a second and a failed one is retried by the next.
- **Opt-in for anything sensitive.** Google Play search and the language model stay off until settings turn them on.

### Tests

- **The cheapest test that fails on the bug.** Logic gets unit tests (Vitest). Database code runs real SQL on PGlite. A layout rule, such as the 1200 px fit or identical column widths, is measured in a real browser at 1200 and 1440 px.
- **Made-up data only.** Fixtures use invented apps, developers, store ids and people.
- **Commands.** Run the app's suite with `npx vitest run --pool=forks --maxWorkers=4` and the collector's with `npm test` in `collectors/app-store`. `npx tsc --noEmit` and `npx eslint .` stay clean.

### How work is done

- **(proposal)** One task is one issue, done in small steps. Each step closes with a report of what was tested and what remains a proposal.
- **(proposal)** A release is an image built from one commit and named after it (`scripts/build-image`). The public copy is refreshed from that commit by `scripts/export-public`, which runs gitleaks and a private denylist first.
- **(proposal)** Each change checks one user-visible outcome and its failure case. The owner's install runs these checks in Kubernetes (owner, 2026-12-30).
- **Never commit secrets, personal data, databases or recordings.** Review the staged files and the diff before each commit.
