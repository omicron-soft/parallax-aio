# Parallax: working agreements

Parallax is a self-hosted marketing control center for apps and websites. Its web side comes from [crawlseo](https://github.com/crawlseo/crawlseo) (MIT), remote `upstream`. Keep upstream's design system (docs/design/system.md): IconMCP icons only, colours only from app/globals.css, one component per job.

- English for code, docs and commits.
- No values of a particular install in code, docs or fixtures: hosts, addresses, people, products, queries. Settings come from the environment (`.env.example`) or the app's own settings; test fixtures use made-up names.
- Sign-in is any OpenID Connect provider (lib/oidc.ts, `OIDC_*`). Google is connected separately for Search Console (lib/google/connect.ts); it is not a sign-in.
- Parallax's own screens: projects (`app/(dashboard)/p/[project]`), the App Store and Google Play (`lib/app-store`, `lib/google-play*`). The store collector is a separate package in `collectors/app-store` with its own `npm test`.
- Tests: `npx vitest run --pool=forks --maxWorkers=4`. One upstream test (structured data migration) can time out at 5 s on a busy machine.
- Image: `scripts/build-image` builds `parallax:<commit>` from a clean checkout.
- Merging upstream: `git fetch upstream && git merge upstream/main`, then run the tests. Expect conflicts in lib/auth.ts, the login page, the logo and the Dockerfile.
- Never print or commit secrets.
- Notes for one install (where it runs, how it deploys, where its secrets live) go in `AGENTS.local.md`, which is never published.
