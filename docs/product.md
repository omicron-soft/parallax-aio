# Product

Parallax is a self-hosted marketing control center for people who make apps and websites. It answers, for each of your products: where it ranks in the App Store and Google Play for the keywords that matter, who ranks around it, what those competitors change, how many installs and visits a keyword is likely worth, and how the product's websites do in Google search. Everything runs on your own server; the data stays there.

The rules it keeps are in [Principles](principles.md).

## Who it is for

- **An indie developer with one or two apps** who wants to know which keywords bring installs and whether the last release moved anything, without a monthly subscription to a store-intelligence service.
- **A small studio with several products**, each with its apps and sites. They want one place for all of them, under their own sign-in.
- **A marketer or founder who watches competitors.** They want to see who climbs for their keywords, what those apps ship, and what their reviews say.

## What it does today

| Area | What you get |
|---|---|
| Projects | One project per product: its App Store app, Google Play package, countries, keywords and websites |
| Positions | Daily ranks of your app and the top results for each keyword and country, in the App Store and, if you turn it on, Google Play. The top five appear with icons, and the history is charted |
| Keywords | Core and exploratory keywords in topics, with popularity, difficulty, estimated traffic and installs, and ideas from an optional language model |
| Performance | Visibility of your app and of each competitor across keywords and countries |
| Competitors | Apps that rank for your keywords, followed automatically or by hand: versions, ratings, reviews, installs (Google Play) and recent changes |
| App cards | One page per app, in each store, with its positions, estimate and the same app in the other store |
| Funnel | Our own app's real figures from App Store Connect and the Play Console, with keys the operator adds: impressions, product page views and first downloads by source and country (App Store), store listing visitors, acquisitions, installs and uninstalls by country (Google Play), conversion, and the newest reviews |
| Websites | Search Console analytics, a site crawler, Core Web Vitals, alerts and a read-only MCP server ([websites](websites.md)) |

## What it does not do (yet)

- **No revenue from the consoles.** The funnel reads downloads, installs and conversion, not sales, proceeds or subscriptions.
- **No Google sign-in.** Only OpenID Connect signs people in. **(proposal)** Offer upstream's Google sign-in again as an option for installs without an identity provider.
- **No history from before the first collection.**

## Direction

- Owner, 2026-12-28: one Parallax for all of the owner's products, built on crawlseo.
- Owner, 2026-12-29: no values of one install in the code; the project is meant to be open source.
- Owner, 2026-12-30: a public copy is refreshed at every release. Development moves to the owner's software factory (Rational Trains), with tests in Kubernetes.
