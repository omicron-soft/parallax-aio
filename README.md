<div align="center">

<img src="docs/brand/parallax-app-icon-256.png" alt="" width="88" height="88" />

# Parallax

**Store and search intelligence for your own apps and websites, on your own server.**

Where your app ranks in the App Store and Google Play, who ranks around it, what a keyword is worth, and how your sites do in Google search: in one self-hosted app.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=flat-square)](LICENSE)
[![Self-hosted](https://img.shields.io/badge/self--hosted-Docker%20Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](#quick-start)
[![Next.js](https://img.shields.io/badge/Next.js-16-000?style=flat-square&logo=nextdotjs)](package.json)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white)](docker-compose.yml)
[![Sign-in: OpenID Connect](https://img.shields.io/badge/sign--in-OpenID%20Connect-F78C40?style=flat-square&logo=openid&logoColor=white)](#quick-start)

[Why](#why-you-would-run-it) · [What you get](#what-you-get) · [How you use it](#how-you-use-it) · [Quick start](#quick-start) · [With an AI agent](#work-on-it-with-an-ai-agent) · [Your data](#your-data-stays-yours) · [Principles](docs/principles.md)

</div>

<p align="center">
  <img src="docs/screenshots/parallax-positions.png" alt="Positions: each keyword with our rank, the number of results, estimated searches a day and the first ten apps" width="900" />
</p>

## Why you would run it

Store-intelligence services charge a monthly fee for each app and keep your keywords and competitors on their servers. If you make a few apps and websites of your own, you need a narrower thing:

- **Your products, your keywords, every day.** Daily positions for the keywords you choose, in the countries you sell in, for your app and for everyone around it.
- **One place for apps and sites.** Each project is one product, with its App Store app, its Google Play package and its websites, with Search Console, crawl health and Core Web Vitals beside the stores.
- **On your server, under your sign-in.** Data lives in your PostgreSQL. People sign in through your own OpenID Connect provider. Parallax sends no usage statistics, and every outside host it calls is [listed](#your-data-stays-yours).

What you copy is a complete Next.js and PostgreSQL application with a store collector, ready for `docker compose up`. It is MIT-licensed: change it, run it, fork it. Its web side grew from [crawlseo](https://github.com/crawlseo/crawlseo); the stores, projects, keywords and estimates are Parallax's own.

## What you get

| | |
|---|---|
| **Projects** | One project per product: its apps in both stores, countries, keywords and websites |
| **Positions** | Your rank and the top results for every keyword and country, daily, with history. The top five appear with icons; hover an app to see it everywhere on the page |
| **Keywords** | Core and exploratory keywords in topics, one meaning across languages, with popularity, difficulty, **[estimated traffic and installs](docs/estimates.md)**, and ideas from any OpenAI-compatible model, local ones included |
| **Performance** | Visibility of your app and each competitor across keywords and countries, day by day |
| **Competitors** | The apps that rank for your keywords, followed automatically or by hand: versions, ratings, reviews, Google Play installs, what changed |
| **App cards** | One page per app with its positions, its estimate and the same app in the other store |
| **Websites** | Search Console analytics, a site crawler, Core Web Vitals, alerts and a read-only MCP server for AI assistants: [docs/websites.md](docs/websites.md) |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/parallax-topics.png" alt="Topics across countries: one meaning, its keyword in each language, our position in each country" /></td>
    <td width="50%"><img src="docs/screenshots/parallax-keywords.png" alt="Keywords with their translations, level, opportunity, popularity, difficulty and estimated searches" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Topics across countries:</b> one meaning, its keyword in every language, our rank in each country</sub></td>
    <td align="center"><sub><b>Keywords:</b> translations linked, level, opportunity, popularity, difficulty</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/parallax-competitors.png" alt="Competitors: our app and the followed ones with rating, ratings, visibility, estimated traffic, reviews and last update" /></td>
    <td width="50%"><img src="docs/screenshots/parallax-reviews.png" alt="Review activity and rating trend of the busiest competitors over two years" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Competitors:</b> ours and the followed, side by side</sub></td>
    <td align="center"><sub><b>Reviews:</b> who is growing and whose users are unhappy</sub></td>
  </tr>
</table>

<sub>Screenshots: a demo project for habit-tracker keywords in the UK, US, German and Polish App Stores, on its first day of collection. The apps are public App Store results; the one marked <i>Ours</i> is an arbitrary public app picked for the demo.</sub>

## How you use it

1. **Create a project** for your product. Tick the stores and countries, and paste your app's store link. Parallax follows your app and the competitors that appear most often in your results.
2. **Add the keywords** you want to be found for. Mark each one *core* or *exploratory*, and group them into topics. Within ten minutes the first positions are in.
3. **Look in the morning.** *Positions* shows what moved overnight. *Competitors* shows who shipped an update or got a wave of reviews. *Keywords* shows which keyword is worth the next release's screenshots and text.
4. **Decide, then check.** Change your store listing, then watch the keyword's position, visibility and estimated installs over the following days.
5. **Tune the estimates** in Settings when you know better: the share of each position, the effect of the rating. Every figure is recomputed at once.

## Quick start

```bash
git clone https://github.com/omicron-soft/parallax-aio.git parallax && cd parallax
cp .env.example .env
# In .env set NEXTAUTH_SECRET (openssl rand -hex 32), POSTGRES_PASSWORD and PARALLAX_REVIEW_SALT.
```

Then pick how people sign in.

**No sign-in provider yet?** Parallax brings [Pocket ID](https://pocket-id.org), which signs people in with passkeys:

```bash
scripts/pocket-id-setup
```

It starts everything, Pocket ID included, connects Parallax to it and fills in `.env`. Then open `http://pocket-id.localhost:1411/setup`, create your account with a passkey, open `http://localhost:3000` and choose **Continue with Pocket ID**.

**Have one already** (Keycloak, Authentik, Authelia, Zitadel, your own Pocket ID)? Register a client with the redirect URL `<NEXTAUTH_URL>/api/auth/callback/oidc`, put `OIDC_ISSUER`, `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET` in `.env`, and start:

```bash
docker compose up -d --build
```

Sign in and create a project. The collector container reads the stores every 10 minutes. New keywords and newly followed apps are collected within that time, and the rest once a day.

| Optional | Setting |
|---|---|
| Search Console for your sites | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: see [Connect Search Console](docs/websites.md#connect-search-console) |
| Keyword ideas from a language model | `PARALLAX_LLM_URL` (any OpenAI-compatible endpoint), `PARALLAX_LLM_KEY`, `PARALLAX_LLM_MODEL` |
| Google Play search positions | `PARALLAX_PLAY_SEARCH=1` with a Chromium. **Read this first:** Google Play's robots.txt disallows its search pages and Google's terms forbid automated access to them, so turning it on is your choice. Parallax reads them like a person, signed out, with uneven pauses, once a day. It stops for the day at a block or a captcha and never tries to get around one. It runs where the collector is installed on a host (`collectors/app-store/host/install.sh`), not in the container |

Every setting is documented in [.env.example](.env.example).

## What is in this repository

```
app/(dashboard)/p/[project]/   Parallax screens: positions, keywords, performance, competitors, app cards
lib/app-store/, lib/google-play*   store logic: positions, competitors, topics, difficulty
lib/estimate/                  the traffic and install model (its parameters are app settings)
collectors/app-store/          the store collector: its own Node package, tests and Dockerfile
docs/principles.md             the rules the product keeps and how its code is shaped
docs/product.md                who it is for, what it does, what it does not do yet
docker-compose.yml             app, worker, collector and PostgreSQL on one host
docs/websites.md               the web side: Search Console, crawler, Core Web Vitals, MCP, jobs, alerts
```

## Your data stays yours

Parallax runs on your server. Your projects, keywords, store readings, crawl results and Google tokens stay in your database. Nobody else receives them, and the app sends no usage statistics.

The app talks to outside services only in these cases:

| Destination | When | What is sent | How to turn it off |
|---|---|---|---|
| Google (Search Console, PageSpeed Insights) | When you connect Google, add a site or sync, run a vitals or index status check, inspect a URL through `/api/v1` or the MCP, or disconnect Google. Also on the schedule: a GSC sync (with Google's generative AI data) and an index status check (URL Inspection of the sitemap URLs the latest crawl read, at most `INDEX_STATUS_DAILY_CAP` a day) per site each day and a vitals check per site each week, or as often as you set in Settings > Schedule | Requests for your own properties and pages | Don't run syncs, vitals or index status checks or URL inspections, or disconnect Google in Settings > Connections. For the schedule: vitals checks Off in Settings > Schedule, `SCHEDULE_GSC_SYNC_HOURS=0`, `SCHEDULE_INDEX_STATUS_HOURS=0`, `SCHEDULE_VITALS_DAYS=0` or `SCHEDULER_ENABLED=false` |
| Bing Webmaster Tools | Only if you add your own Bing API key; then also a sync per site each day | Requests for your own Bing sites | Remove the key in Settings > Connections, or `SCHEDULE_BING_SYNC_HOURS=0` |
| DataForSEO | Only if you add your own DataForSEO key | The keyword and domain queries you run, with the site's market (country and language) | Remove the key in Settings > Connections |
| Google autocomplete | Keyword suggestions when DataForSEO is not set up | The seed keyword you typed, with the site's market language and country | Don't use keyword suggestions |
| Sites you crawl | When you start a crawl, and on the schedule a crawl of each site each week, or as often as you set in Settings > Schedule (Docker) | Normal HTTP requests from your server, to the site and to the addresses its redirects point to | Don't start a crawl; for the schedule: crawls Off in Settings > Schedule, `SCHEDULE_CRAWL_DAYS=0` or `SCHEDULER_ENABLED=false` |
| Your alert webhook | Only if you set a webhook URL in Settings > Alert webhook: when alerts fire, and when you click Send test | A signed JSON POST with the alerts that fired (type, message, site id and domain), to your own URL only | Remove the webhook in Settings; `ALERT_WEBHOOKS_ENABLED=false` turns webhooks off for the whole instance |
| Your SMTP server | Only if the operator sets `SMTP_HOST` and `SMTP_FROM` and you turn on Settings > Email alerts: when alerts fire, and when you click Send test | An email with the alerts that fired (type, message and domain, plain text and simple HTML, no tracking, links only to this instance), through the SMTP server the operator set, to the addresses you entered | Turn off Email alerts in Settings; `ALERT_EMAILS_ENABLED=false` or no `SMTP_HOST` turns email off for the whole instance |
| App Store (Apple's public Search API, lookup and reviews feed) | Every 10 minutes, for the queries and countries of each project that has the App Store on and no reading yet today; competitors' store pages and reviews once a day; on Keywords when you press Check | The project's queries, app IDs and countries | Switch the App Store off in the project's settings, or stop the collector |
| Google Play app pages (`/store/apps/details` only) | Once a day per followed app and country, for projects with Google Play on | The package names and countries | Switch Google Play off in the project's settings, or stop the collector |
| Store icons (`*.mzstatic.com`, `play-lh.googleusercontent.com`) through `/api/icons` | Once per icon, the first time a page shows it; then from disk | The icon URL | Nothing to turn off: the icons belong to apps already shown |
| Your store consoles (App Store Connect API; Play Developer API and the Play Console's report bucket) | Only with keys the operator adds (`PARALLAX_ASC_*`, `PARALLAX_PLAY_*`, see [Store consoles](#store-consoles)); then once a day per project with our own app set. Apple's report files come from the download addresses Apple's API returns | Our own app's ID or package name; the keys sign each request | Leave the `PARALLAX_ASC_*` and `PARALLAX_PLAY_*` settings unset |
| Google Play search (`/store/search`), in a headless browser, signed out | Off unless the collector runs with `PARALLAX_PLAY_SEARCH=1` and `PARALLAX_CHROME_PATH`; then once a day per followed query and country, an uneven pause of 8 to 20 s between searches. Google Play's robots.txt disallows these pages and Google's terms forbid automated access to them: turning it on is the operator's choice. A block or captcha page stops it until the next day; nothing tries to get around one | The queries and countries | Leave `PARALLAX_PLAY_SEARCH` unset |
| App Store search hints | On Keywords, only when you press Suggest | The letters you typed and the country | Don't use Suggest |
| Your OpenID Connect provider | When someone signs in | The usual OpenID Connect sign-in, from the browser and the server | Nothing to turn off: it is how people sign in |
| Your language model endpoint | Only if `PARALLAX_LLM_URL` is set: when the weekly research or **Ask again** asks for keyword ideas | The project's keywords and countries | Leave `PARALLAX_LLM_URL` unset |
| GitHub releases API | Off in `docker-compose.yml`. When turned on, once a day | A request for the latest upstream release. No data about you or your instance. GitHub sees your server's IP address | `CRAWLSEO_UPDATE_CHECK=false` (the default in `docker-compose.yml`) |

Nothing else leaves your server. Alerts are shown in the app, sent to your webhook if you set one, and emailed through the operator's own SMTP server if you turn that on. Nothing goes through a Parallax service.

The hosts behind these rows are `accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`, `searchconsole.googleapis.com`, `ssl.bing.com`, `api.dataforseo.com`, `suggestqueries.google.com`, `itunes.apple.com`, `search.itunes.apple.com`, `play.google.com`, `mzstatic.com`, `play-lh.googleusercontent.com`, `api.appstoreconnect.apple.com`, `androidpublisher.googleapis.com`, `storage.googleapis.com` and `api.github.com`, plus the sites you crawl, the webhook URL you set yourself and the SMTP server the operator sets in `SMTP_HOST`. The list the tests check new code against is [`outbound-hosts.json`](outbound-hosts.json). Your Google profile picture, if you have one, is loaded by your browser from Google, not by the server.

### Store consoles

Your own app's real figures, beside the estimates: App Store impressions, product page views and first downloads by country and source (App Store Connect Analytics Reports), Google Play installs, uninstalls and store listing visitors and acquisitions by country (Play Console bulk reports), and reviews from both consoles. The collector reads them once a day, only for projects whose App Store ID or Google Play package is set, and only with keys you add to its settings:

| Setting | What it is |
|---|---|
| `PARALLAX_ASC_ISSUER_ID`, `PARALLAX_ASC_KEY_ID`, `PARALLAX_ASC_PRIVATE_KEY` | An App Store Connect team key (Users and Access > Integrations). Analytics reports need the Admin role; the key's `.p8` text goes in `PARALLAX_ASC_PRIVATE_KEY` |
| `PARALLAX_PLAY_SERVICE_ACCOUNT` | A Google Cloud service account's JSON key, invited in Play Console > Users and permissions with the account-wide permission *View app information and download bulk reports (read-only)*; the Google Play Android Developer API enabled in its project |
| `PARALLAX_PLAY_REPORTS_BUCKET` | Optional: the bucket from Play Console > Download reports > Statistics > Copy Cloud Storage URI (`gs://pubsite_prod_…`). Without it, only reviews are read |

Apple builds analytics reports only after an ongoing report request exists for the app. Create it once with `npm run console-request` in `collectors/app-store` (with the settings above), which prints what it is about to create and asks first. Apple stops a request nobody reads, which is why the collector reads it daily. The first figures arrive a day or two later, and a new service account may wait some hours before Google opens the report bucket to it.

The collector never writes to a console. Keys stay in its settings and in memory: it never logs or stores them.

## Run on a server

The defaults suit a local machine. On a server reachable from the internet:

1. **Publish the app on loopback only.** In `docker-compose.yml`, map `"127.0.0.1:3000:3000"`. Docker's published ports bypass host firewalls such as ufw.
2. **Put HTTPS in front**, e.g. [Caddy](https://caddyserver.com/) with `reverse_proxy 127.0.0.1:3000` for your domain.
3. **Set the public URL.** `NEXTAUTH_URL=https://parallax.example.com`, `AUTH_TRUST_HOST=true`. Register `https://parallax.example.com/api/auth/callback/oidc` in your identity provider, and `https://parallax.example.com/api/google/callback` in the Google OAuth client if you connect Search Console.
4. **Choose who gets in.** `OIDC_ALLOWED_GROUP` admits only one group of your provider.
5. **Set your own secrets** before the first start: `POSTGRES_PASSWORD`, `NEXTAUTH_SECRET`, `PARALLAX_REVIEW_SALT`.

## Work on it with an AI agent

Parallax is written to be worked on with a coding agent such as Claude Code, Codex or Cursor. Point the agent at the repository and it finds:

- **[AGENTS.md](AGENTS.md)**: the working agreements. `CLAUDE.md` imports it. Put notes about your own install in `AGENTS.local.md`, which `CLAUDE.md` also reads; keep that file out of anything you publish.
- **[docs/principles.md](docs/principles.md)**: what the product must keep (binding) and how its code is shaped (advice). Ask the agent to read it before it changes anything.
- **[docs/product.md](docs/product.md)**: who Parallax is for and what it does not do yet.
- **[.env.example](.env.example)**: every setting, explained.
- **Tests** that tell it when it broke something: `npx vitest run --pool=forks --maxWorkers=4`, and `npm test` in `collectors/app-store`.

A good first prompt: *"Read AGENTS.md and docs/principles.md, then help me install Parallax with docker compose for my app <store link> and the keywords I care about."*

## Principles

Parallax follows a short list of binding product principles. Among them: switching a store or a view moves nothing on the page. No table scrolls sideways at 1200 px. A keyword and its translations are one keyword. Estimates are labelled and tunable. Nothing irreversible happens without a confirmation that says what will happen. The engineering recommendations beside them cover the stack, the two database schemas, the collector and tests. Read [docs/principles.md](docs/principles.md) before you change the product, and [docs/product.md](docs/product.md) for its scope.

## Contributing

Issues and pull requests are welcome, from people and from their agents. Read [docs/principles.md](docs/principles.md) first: a change that breaks a product principle needs a word with the maintainers before the code. Keep pull requests small, with tests. See [CONTRIBUTING.md](CONTRIBUTING.md) for the details.

## From the team behind Paranoid

<a href="https://paranoid.pomerania.solutions/"><img src="https://paranoid.pomerania.solutions/assets/preview.png" alt="Paranoid: private chats, your network" width="900" /></a>

Parallax is made by the people who build [Paranoid](https://paranoid.pomerania.solutions/), a lightweight, open-source messenger for Android and Linux with end-to-end encryption and nodes you run yourself. The same idea runs through both: your data on machines you control, and no service in the middle.

<p>
  <a href="https://paranoid.pomerania.solutions/demo/?view=chat/anna"><img src="https://paranoid.pomerania.solutions/assets/anna.svg" alt="Anna" width="56" /></a>
  <a href="https://paranoid.pomerania.solutions/demo/?view=nodes"><img src="https://paranoid.pomerania.solutions/assets/boris.svg" alt="Boris" width="56" /></a>
  <a href="https://paranoid.pomerania.solutions/demo/?view=code/jonas"><img src="https://paranoid.pomerania.solutions/assets/jonas.svg" alt="Jonas" width="56" /></a>
</p>

[Try the Paranoid demo](https://paranoid.pomerania.solutions/demo/) · [Releases](https://paranoid.pomerania.solutions/releases/) · [Downloads](https://paranoid.pomerania.solutions/downloads/)

## License and credits

MIT: see [LICENSE](LICENSE) and [NOTICE](NOTICE).

<a href="https://github.com/crawlseo/crawlseo"><img src="docs/brand/crawlseo-lockup.svg" alt="crawlseo" height="22" /></a>

The web side of Parallax (Search Console, the crawler, Core Web Vitals, MCP, alerts) grew from [crawlseo](https://github.com/crawlseo/crawlseo), an open-source SEO monitor, MIT. Icons are from [IconMCP](https://iconmcp.com) and flags from [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons), both MIT.
