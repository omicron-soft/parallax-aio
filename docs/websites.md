# Websites: Search Console, crawler, Core Web Vitals, MCP

The web side of Parallax, for the websites of your projects. It comes from [crawlseo](https://github.com/crawlseo/crawlseo), and Parallax keeps it close to upstream. The store side, which is what Parallax is mainly for, is in the [README](../README.md).

## What you get

### Search Console analytics

Keywords, pages, clicks, impressions, position tracking with 28-day comparison and delta indicators.

**Google AI Overviews and AI Mode.** Clicks and impressions your pages get from Google's generative AI features, from the Search Console API's `generativeAi` scope: AI clicks and AI impressions columns on Pages, and a card on the overview with clicks, impressions and CTR for the selected period. See [Google AI data](#google-ai-data).

### Site crawler

Crawl up to 2,000 pages by default (`CRAWL_MAX_PAGES` sets the server's limit) with concurrent fetching. Health score, 25 issue types, content scoring, and remediation guidance.

The crawler (`ParallaxBot/1.0`, or `CRAWLER_USER_AGENT`) follows robots.txt per RFC 9309: each host (the bare domain and www included) is checked against its own robots.txt, redirect targets are checked before they are followed, a robots.txt that answers 429 or 5xx, times out or fails with a network error skips that host, and Crawl-delay is honoured. The crawl page lists what robots.txt kept it from.

Pages marked noindex are crawled but not scored. A page counts as noindex when a `<meta name="robots">` or `<meta name="googlebot">` tag, or the `X-Robots-Tag` response header (for all crawlers or `googlebot:`), says `noindex` or `none`; directives for other crawlers are ignored, and when the tag and the header disagree, noindex wins. Its links are still followed (`noindex, follow` is common), but it has no issues and does not count toward the health score, the issue counts or the content average, in the app, in `/api/v1` and in the MCP tools. The crawl page shows how many there were and a noindex filter on the crawled pages, so an accidental noindex is easy to spot. A broken page is still reported as broken, noindex or not. Crawls from before this change keep the score they were given.

Every crawled page is also read for structured data and social tags, so you see what search engines, AI answers and link previews get from it. Parallax only reads; it never changes your site.

- **Structured data:** every `<script type="application/ld+json">` block (several per page and `@graph` arrays included) and microdata `itemtype`. Each page stores the schema types found (Organization, WebSite, Article, Product, FAQPage, BreadcrumbList, LocalBusiness and any other) and the blocks that do not parse. Issues: **Invalid JSON-LD** (warning), **No site schema** when the home page has no Organization or WebSite (or a common Organization subtype such as LocalBusiness; warning), and **Incomplete schema** (warning) when a type lacks its basics: Article a headline, Product a name plus offers, review or aggregateRating, Organization a name and url, FAQPage its mainEntity. That is the whole rule list, in [`lib/crawler/schema-rules.ts`](../lib/crawler/schema-rules.ts); it is not a full Schema.org validator.
- **Social tags:** `og:title`, `og:description`, `og:image` and `twitter:card`. Issues: **Missing OG tags**, **OG image not usable** (not an absolute URL, or the image does not answer 200 after redirects) and **No twitter:card**, all info. They shape link previews, not search, so they do not count toward the health score. Each distinct `og:image` URL is requested at most once per crawl (200 at most), through the same path as a page: robots.txt of the image's host, Crawl-delay and the crawl's time limit. An image that robots.txt or a limit kept it from is reported as not checked, not as broken.
- **llms.txt:** each crawl requests `/llms.txt` (and `/llms-full.txt` when llms.txt is valid) through the same robots.txt path as a page, and says whether it is a real Markdown file, an HTML page or bot challenge answering with status 200, a stub, a copy of robots.txt, missing or unreachable. Issues: **llms.txt is not a file**, **llms.txt is incomplete** and **llms-full.txt repeats llms.txt**, all info. No AI vendor has confirmed that it reads the file, so a missing llms.txt is not an issue and none of this counts toward the health score. The rules are in [`lib/crawler/llms-txt.ts`](../lib/crawler/llms-txt.ts).

noindex pages follow the rule above: their tags are stored, but they have no issues and are not counted. The crawl page has a Structured data and a Social tags summary (pages per schema type, pages without schema, pages missing Open Graph tags), Schema and Social tags columns and a filter on the crawled pages, and a filter by issue type on the issues. `GET /api/v1/sites/{siteId}/crawls/{id}/pages` and the MCP tool `get_page_tags` return the same data, with `filter=no_schema`, `invalid_schema`, `missing_og`, `missing_og_image`, `broken_og_image` or `missing_twitter_card`. Crawls from before this change show nothing until the next crawl.

### MCP server for AI assistants

16 read-only tools for Claude, Cursor and other MCP clients, over HTTP at `/mcp` or over stdio, with access keys from Settings. Ask about your Search Console data, crawl issues, structured data, index status, Core Web Vitals and opportunities without opening the dashboard. See [MCP](#mcp).

### More

| | Feature | Description |
|---|---|---|
| ⚡ | **Core Web Vitals** | LCP, CLS, INP, TTFB via PageSpeed Insights with mobile/desktop comparison |
| 🔑 | **Keyword Research** | DataForSEO-powered keyword ideas with volume, difficulty, CPC. Free Google Autocomplete fallback |
| 🔗 | **Backlinks** | Backlink profile, referring domains, anchor text, dofollow/nofollow analysis |
| 📊 | **Rank Tracking** | Historical position snapshots with saved keywords and notes |
| 💡 | **SEO Opportunities** | Striking distance keywords, low CTR, content decay, cannibalization detection |
| 🔔 | **Alerts** | Traffic drops, position drops, low crawl health, sites that are mostly noindex and degraded vitals. Checked after each sync and crawl and when you press Evaluate now, shown in the app, and sent to your [webhook](#alert-webhooks) and [email](#alert-emails) if you set them up |
| 📥 | **CSV Export** | Export keywords and pages data for offline analysis |

GSC syncs, crawls and Core Web Vitals checks run when you start them in the app, and also on a schedule; see [Background jobs](#background-jobs).

## Connect Search Console

Google is not a sign-in in Parallax: you connect it in **Settings > Connections** to read Search Console.

1. In the [Google Cloud Console](https://console.cloud.google.com/), create a project (or pick one) and enable the **Google Search Console API**.
2. **Credentials > Create credentials > OAuth client ID**, application type **Web application**.
3. Authorized redirect URI: `<NEXTAUTH_URL>/api/google/callback`, e.g. `http://localhost:3000/api/google/callback`.
4. Put the client ID and secret in `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart.

Scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/webmasters.readonly`.

## Search Console data

What a GSC sync stores, and how the dashboard counts it:

- **Totals:** Google's property totals per day (`searchanalytics.query` with dimensions `date` only), for the last 184 days, in one request. The clicks, impressions, position and CTR cards, the traffic chart and the `/api/v1` and MCP overview read these, so no row limit and no anonymised query makes them undercount. Only days Google calls final are stored. A final day with no row from Google is stored as zero.
- **Detail:** pages and keywords one day at a time, paging through Google's 25,000 rows per request. Google returns at most 50,000 rows per day: a day that reaches that is marked truncated, and its totals stay whole. A regular sync refreshes 28 days; the first sync of a property fetches 56, so a 28-day period has a full period before it.
- **Honest outcome:** each sync leaves an import record with its range, status (complete, partial, failed) and counts. A day is replaced only after all of its rows are saved; a day whose request or write fails keeps its earlier rows, and the Sync button says how many days were imported, truncated or not saved, and why.
- **Comparisons:** a change is shown only when the period before is fully covered. Otherwise a card says "No previous period yet", or "New traffic" when Google reported zero for that period.
- **Calendar:** Search Console days are Pacific time. "Today" is resolved in `America/Los_Angeles`, and the default ranges of the dashboard, the chart, rank history and `/api/v1` end on the last complete Google day (today minus 3 days). Explicit `startDate` and `endDate` in `/api/v1` are kept as given; keywords, pages and traffic also return `coverage` for the period. Bing keeps its own calendar.

## Hidden (anonymised) queries

People often ask whether Parallax "solves (not provided)". It does not, and no tool can: Search Console keeps rare queries private, and nobody outside Google can see which queries those are. What Parallax shows instead is exactly how many clicks they bring and where those clicks land.

How it is measured: Search Console leaves anonymised queries out of every report that has the query dimension, and keeps their clicks in every report without it. So the hidden clicks are the difference between the two, compared like with like:

- **Site:** the property totals per day minus the sum of all query rows for the same days.
- **Page:** the page's own rows (dimension page) minus the sum of the query rows that landed on that page.
- **Device and country:** device-only or country-only rows minus the sum of the query rows for that device or country.

Every number is computed from Search Console data; nothing is estimated. Clicks are the main figure. Search Console counts impressions differently per property and per page, so impressions are shown only where both sides count them the same way (pages). When rounding or late data makes the query rows add up to more than the total, the hidden figure is shown as 0 and flagged.

A row the sync failed to fetch would look exactly like an anonymised one. So the sync pages through every query row of a day, and records per day whether that worked in full. A day that hit Google's 50,000 rows a day, had a failed request or a row that could not be read has no hidden figure, and any period that contains it shows "Not available for this period" instead of a number. A small site where every query is anonymised shows 100% hidden: that is a real answer, not an error.

Where to find it: the Overview has a Hidden queries card (share of clicks, hidden clicks, the change against the period before, and the split by device and top countries), the Pages table has a sortable Hidden column, and the Keywords list says how many clicks the queries it cannot list account for. Each sync makes two extra requests for this: device-only and country-only rows for the detail range. The first sync after upgrading fetches 56 days of detail, so a 28-day period has a period before it to compare with; longer periods become available as the synced days add up.

## Google AI data

Since 9 December 2026 the Search Console API reports Google's generative AI performance: `searchanalytics.query` with `"scope": "generativeAi"`. After every GSC sync (scheduled, from the Sync button, or when a site is added) the app queues a `gsc-ai-sync` job that asks for it:

- **What:** clicks and impressions per page and day, for `web` (AI Overviews and AI Mode in Search) and `discover` (generative AI features in Discover), plus Google's daily total for the whole property, so the overview matches the Search Console report even when one AI answer shows two of your pages.
- **What not:** Google gives no queries and no average position for this data, and it covers Google Search and Discover only.
- **When:** the first sync of a property backfills from 18 May 2026, the first day Google has. Every sync after that refreshes the last 28 days, the same window as the main GSC sync, because Google revises recent days. Pointing a site at another property clears its AI data and backfills again.
- **Where:** the Pages page has AI clicks and AI impressions columns (sortable; a page Google reported nothing for shows 0), and the overview has a "Google AI Overviews and AI Mode" card with clicks, impressions and CTR for the selected period, plus Discover when it has any.
- **Permissions and quota:** the same read-only Search Console scope as before, nothing new to grant. Each sync makes four requests per site (two search types, by page and by day), more only for a property with over 25,000 rows. A failure, an exhausted quota included, is retried with the queue's backoff.

No rows from Google means no AI impressions in the period, not an error. `SCHEDULE_GSC_SYNC_HOURS` and `SCHEDULER_ENABLED` control it together with the GSC sync.

## MCP

Parallax has an MCP (Model Context Protocol) server, so Claude, Cursor and other MCP clients can read your SEO data.

**The MCP is read-only.** Its tools read your data and nothing else: no tool writes, changes, queues or triggers anything. There is no `run_crawl` and no sync; crawls and syncs start in the app or on the schedule. Every tool reads through your instance's API (`/api/v1`) with an access key, never from the database, and a key sees the sites of its own account only.

### Create a key

1. Open **Settings > MCP** in Parallax and choose **Turn on**. MCP is off until you do, and while it is off every key is refused.
2. Give the key a name and choose **Create key**. Copy the key: it is stored hashed and shown only once.
3. The list shows when each key was last used. **Revoke** stops a key at once.

### Connect Claude Code

Over HTTP, to your instance's `/mcp` endpoint:

```bash
claude mcp add --transport http Parallax https://seo.example.com/mcp --header "Authorization: Bearer <key>"
```

Or over stdio with the `@crawlseo/mcp` package, against your instance:

```bash
claude mcp add parallax -e CRAWLSEO_URL=http://localhost:3000 -e CRAWLSEO_API_KEY=<key> -- npx -y @crawlseo/mcp
```

Replace `https://seo.example.com` and `http://localhost:3000` with your instance's address. `/mcp` refuses a request without a key, with a wrong key or with a revoked key (401), and every key while MCP is off for that account (403). `/health` answers without a key. Each key may make `API_RATE_LIMIT_PER_MINUTE` requests a minute to `/mcp` and `/api/v1` together (default 60); a tool call counts once. The package also has an HTTP mode; see [`packages/mcp`](../packages/mcp/README.md).

### Other MCP clients

Any MCP client that accepts an access key can use the same tools: over stdio with the key in an environment variable, or over streamable HTTP with the key in an `Authorization` header. Clients such as Claude Desktop and Cursor take a JSON config like this one:

```json
{
  "mcpServers": {
    "Parallax": {
      "command": "npx",
      "args": ["-y", "@crawlseo/mcp"],
      "env": { "CRAWLSEO_URL": "http://localhost:3000", "CRAWLSEO_API_KEY": "<key>" }
    }
  }
}
```

Tested end to end with Claude Code.

### Tools

| Tool | What it reads |
|---|---|
| `list_sites` | Your sites with their IDs, Search Console and Bing Webmaster properties |
| `get_site_overview` | Clicks, impressions, position and CTR over 28 days against the 28 before, the latest crawl and vitals |
| `get_keywords` | Top Search Console queries, for the last N days or a date range |
| `get_pages` | Top pages, for the last N days or a date range |
| `get_traffic` | Daily clicks and impressions, for the last N days or a date range |
| `list_crawls` | The latest crawls with status, pages, issues and health score |
| `get_crawl_issues` | Issues of a crawl (the latest completed one by default), by severity or type |
| `get_page_tags` | Structured data and social tags of a crawl's pages: schema types, invalid or incomplete JSON-LD, missing Open Graph tags, broken `og:image`, `twitter:card`, with a summary and filters such as `no_schema` or `missing_og_image` |
| `get_vitals` | Core Web Vitals reports: performance score, LCP, CLS, INP, TTFB |
| `get_opportunities` | Striking distance, low CTR, content decay and cannibalization |
| `get_bing_traffic` | Bing daily clicks, impressions and pages crawled, with Bing's indexed-page and crawl-error counts per day |
| `get_bing_keywords` | Top Bing queries, summed over the weeks that end in the period (Bing reports by week) |
| `get_bing_pages` | Top pages in Bing, summed the same way |
| `get_saved_keywords` | Your saved keywords with their notes and Search Console totals, for the last N days or a date range |
| `inspect_url` | Google's URL Inspection of one page, asked of Google live: verdict and coverage, last crawl, fetch and robots.txt state, canonicals, sitemaps and referring pages |
| `get_index_status` | Which pages are on Google and which are not, from the stored scheduled checks: reason, last Google crawl, since when, and recent changes. Asks Google nothing; `inspect_url` is the live check |

The MCP talks only to your own instance, so it adds no outside service to [Your data stays yours](../README.md#your-data-stays-yours). `inspect_url` (and `GET /api/v1/sites/{siteId}/url-inspection?url=`) has your instance ask Google's URL Inspection API about that one URL (the Google row in that table); the result is not stored, and each call counts toward Google's URL Inspection quota for the property.

## Background jobs

Crawls, vitals checks, GSC and Bing syncs and alert evaluation run as jobs in a
queue in your Postgres database. A job that fails for a reason a retry can fix
(a timeout, a network error) is retried after 1, 5 and 25 minutes. One that
cannot be fixed by waiting (an expired Google connection, a missing key, an
exhausted PageSpeed quota) fails at once with its reason. The buttons show
when a job is queued, running or waiting to retry.

**Who runs the jobs** is set by `WORKER_MODE`:

| Setup | App | Worker |
|---|---|---|
| Docker Compose from this repository (recommended) | `off` | `worker` service, `node worker.cjs` |
| One container, or `npm start` | `inline` (the default): the app runs them | none |
| Vercel | `inline`: see [Vercel](#vercel) | none |

An install upgraded from 0.2.x with its old `docker-compose.yml` keeps working
without changes: the app has no `WORKER_MODE`, so it runs the jobs itself, as
it ran crawls before. To move to the worker, take the `worker` service and the
app's `WORKER_MODE: "off"` line from the current `docker-compose.yml`. If the
worker is not running, the buttons say that queued jobs are not being picked up.

On `docker compose stop` (SIGTERM) the worker lets a running sync finish
(up to `WORKER_SHUTDOWN_GRACE_SECONDS`, 25 s by default) and puts a running
crawl back in the queue; it starts again when the worker does. A job whose
process died without stopping is taken back after `JOB_STALE_SECONDS`.

**The schedule.** For every site the app queues a GSC sync and, with a Bing
property and key, a Bing sync each day, then an alert evaluation after each
sync. A site with a Search Console property also gets an index status check
each day: Google's URL Inspection of the URLs in its sitemap, as its latest
crawl read them, up to `INDEX_STATUS_DAILY_CAP` a day, never-inspected URLs
first and then the oldest. A site with no sitemap gets no check; a URL that was
on Google goes on being inspected after it leaves the sitemap, until Google
drops it. Each site also gets a crawl (with the page count of its last crawl) and a vitals
check each week. After an upgrade, for a new site, or when crawls or
vitals checks are turned on (or a worker is added to a Vercel database), the
first scheduled crawl and vitals check are spread over the first week, never
sooner than a week after the site's last crawl or check, so none of these
crawls every site at once. Set the intervals with the `SCHEDULE_*` variables (0 turns
one off), or turn the schedule off with `SCHEDULER_ENABLED=false`; the buttons
keep working either way.

Each user can change the crawl and vitals intervals of their own sites in
**Settings > Schedule**: the server default, off, or every 1, 3, 7, 14 or 28
days. A change applies from the next scheduling pass (within 10 minutes),
measured from the site's last crawl or check. The `SCHEDULE_*` values are the
default for everyone who sets nothing, and a type the server turns off
(`SCHEDULE_CRAWL_DAYS=0`, `SCHEDULE_VITALS_DAYS=0` or `SCHEDULER_ENABLED=false`)
stays off whatever a user set. Scheduled crawls and vitals checks need the
worker or an app in inline mode, so on Vercel these settings apply only when a
worker is connected to the same database.

## Alert webhooks

Alerts are checked after each GSC or Bing sync, after each crawl and when you
click Evaluate now on a site's Alerts page. To get the ones that fire outside the app, set a
webhook in **Settings > Alert webhook**: a URL of your own (n8n, Zapier, Make, a
small script) and a signing secret of at least 16 characters (Generate makes
one; copy it before you save, it is not shown again). **Send test** sends one
`test` event with the values in the form and shows what your endpoint answered.

Each delivery is a JSON POST:

```json
{
  "event": "alert.fired",
  "id": "cmh0c9x2k0001",
  "firedAt": "2026-10-19T05:02:11.000Z",
  "site": { "id": "cmgz...", "domain": "example.com" },
  "alerts": [
    {
      "id": "cmgy...",
      "type": "TRAFFIC_DROP",
      "message": "Traffic drop on example.com: clicks -34.2% vs prior week",
      "previousFiredAt": null
    }
  ],
  "url": "https://seo.example.com/sites/cmgz.../alerts",
  "crawlseo": { "version": "0.4.0" }
}
```

`url` is set when `NEXTAUTH_URL` is. All alerts of one site from one
evaluation come in one delivery. An alert that keeps firing (a traffic drop
lasts days) is sent again at most once a day.

Headers:

| Header | Value |
|---|---|
| `X-Crawlseo-Event` | `alert.fired` or `test` |
| `X-Crawlseo-Delivery` | The delivery id, the same on every retry: use it to drop duplicates |
| `X-Crawlseo-Timestamp` | Unix time in seconds when this attempt was signed |
| `X-Crawlseo-Signature` | `sha256=` and the hex HMAC-SHA256 of `<timestamp>.<raw body>` with your secret |

To verify a delivery, compute the HMAC over the raw body before parsing it,
compare in constant time and refuse old timestamps:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function verify(rawBody, headers, secret) {
  const timestamp = headers["x-crawlseo-timestamp"];
  const expected = "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  const given = Buffer.from(headers["x-crawlseo-signature"] ?? "");
  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  return fresh && given.length === expected.length && timingSafeEqual(given, Buffer.from(expected));
}
```

Answer with any 2xx status. A network error, a timeout (10 s), or HTTP 408,
425, 429 or 5xx is retried after about 1, 5, 25 and 60 minutes; after the
fifth attempt the delivery fails. Any other status fails it at once, and
redirects are not followed (set the final URL). Settings shows the last
delivery and its error. On Vercel a failed delivery is retried in the same
request after 2, 10 and 30 seconds, then at the next cron run.

**Telegram, Slack, Discord.** Parallax has no built-in chat integrations.
Point the webhook at a relay of your own (n8n, Make, Zapier or a small script)
that verifies the signature as above and forwards the alert text to your chat.
In n8n that is a Webhook node, a Code node that checks the signature, and a
Telegram, Slack or Discord node. A minimal Node script for Telegram, with your
own bot token and chat id in the environment:

```js
// relay.mjs: Parallax alert webhook -> Telegram. Node 18+, no dependencies.
import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";

const { WEBHOOK_SECRET, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, PORT = "8787" } = process.env;
if (!WEBHOOK_SECRET || !TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) throw new Error("Set WEBHOOK_SECRET, TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID");

function verify(rawBody, headers) {
  const timestamp = headers["x-crawlseo-timestamp"];
  const expected = "sha256=" + createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}.${rawBody}`).digest("hex");
  const given = Buffer.from(headers["x-crawlseo-signature"] ?? "");
  const fresh = Math.abs(Date.now() / 1000 - Number(timestamp)) < 300;
  return fresh && given.length === expected.length && timingSafeEqual(given, Buffer.from(expected));
}

createServer(async (req, res) => {
  try {
    if (req.method !== "POST" || !(Number(req.headers["content-length"]) < 1e6)) return res.writeHead(400).end();
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    if (!verify(raw, req.headers)) return res.writeHead(401).end();
    const p = JSON.parse(raw);
    const lines = p.event === "test" ? [p.message] : Array.isArray(p.alerts) ? p.alerts.map((a) => a.message) : [];
    if (!lines.length) return res.writeHead(204).end(); // an event this relay does not forward
    const text = [...lines, p.url].filter(Boolean).join("\n").slice(0, 4096);
    const sent = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text }), signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
    res.writeHead(sent ? 200 : 502).end(); // 502: Parallax retries later
  } catch { if (!res.headersSent) res.writeHead(400).end(); } // bad JSON or a broken request: never crash
}).listen(Number(PORT));
```

Run it with `WEBHOOK_SECRET`, `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` set,
behind HTTPS, and set its URL in **Settings > Alert webhook**. For Slack or
Discord, post the same text to an incoming webhook URL instead (`{ text }`
for Slack, `{ content }` for Discord, which takes at most 2000 characters). A relay on your own network needs
`ALERT_WEBHOOK_ALLOW_PRIVATE=true` (see below).

**Where webhooks may go.** The URL is checked with the same guard as the
crawler, on save and again on every connection, so a name that resolves to a
private, loopback, link-local or reserved address is refused, also when its
DNS answer changes later. For a receiver on your own network, such as n8n in
the same Docker network (`http://n8n:5678/webhook/...`), the operator sets
`ALERT_WEBHOOK_ALLOW_PRIVATE=true`. That allows 10/8, 172.16/12, 192.168/16,
100.64/10, loopback and fc00::/7; link-local addresses (including the cloud
metadata address 169.254.169.254) and reserved ranges stay blocked. It is a
server setting, not a per-user one, so on a shared instance users cannot reach
the server's network unless you allow it. `ALERT_WEBHOOKS_ENABLED=false` turns
webhooks off for the instance.

## Alert emails

The same alerts that reach the webhook can be emailed, through an SMTP server
the operator of the instance sets up. Parallax sends no email through any
service of its own: without SMTP settings, nothing is emailed.

The operator sets these in the environment (`.env` with Docker) and restarts
the app:

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=587          # default 587, or 465 with SMTP_SECURE=true
SMTP_SECURE=false      # true: TLS from the start (port 465); false: STARTTLS when offered
SMTP_USER=alerts@example.com
SMTP_PASSWORD=your-smtp-password
SMTP_FROM="Parallax <alerts@example.com>"
```

`SMTP_HOST` and `SMTP_FROM` are required; leave `SMTP_USER` out for a server
that takes mail without a login. Any SMTP server works: your mail provider's,
a transactional email service or a relay on your own network. Many providers
want an app password or an API key as `SMTP_PASSWORD` rather than your account
password, and a sender address on a domain they verified; their SMTP
documentation names the host, port and TLS mode. The login stays in the
environment: it is never stored in the database, never returned by an API,
never shown in Settings and never logged (errors are shown without it).

Each user then opens **Settings > Email alerts**, enters up to 5 addresses,
turns on **Email fired alerts** and saves. **Send test** sends one test
email to the addresses in the form and shows the SMTP server's answer.

**Recipients are not verified.** On an instance with open sign-up, any user
can have your SMTP server send alert emails, and up to 5 test emails per 10
minutes (counted per app process, each to up to 5 addresses), to any address
they enter. If you allow open sign-up, know that mail sent this way goes out
under your SMTP account and sender address. `DISABLE_REGISTRATION=true` stops
new accounts from doing so (accounts that already signed in keep their
access); `ALERT_EMAILS_ENABLED=false` turns email off for everyone.

All alerts of one site from one evaluation come in one email, plain text plus
simple HTML, with no tracking pixel, no remote image and no link except to
this instance (when `NEXTAUTH_URL` is set). An alert that keeps firing is
emailed again at most once a day, as with webhooks. Sending is best effort
and never holds up a crawl, a sync or an alert evaluation: a network error, a
timeout (10 s for each step: DNS, connect, greeting, each answer) or a temporary SMTP answer (4xx) is retried after about 1 and
5 minutes (on Vercel within the request, then at the next cron run), any
other failure ends it at once, and Settings shows the last
email and its error. `ALERT_EMAILS_ENABLED=false` turns alert emails off for
the instance.
