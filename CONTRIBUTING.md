# Contributing to Parallax

Thanks for helping. Issues and pull requests of every size are welcome: a typo, a fix, a feature, a better estimate model. They are welcome from people and from their coding agents alike.

## Before you write code

- **Read [docs/principles.md](docs/principles.md).** Its product principles bind. Some examples: switching a store or a view moves nothing on the page, no table scrolls sideways at 1200 px, a keyword and its translations are one keyword, and nothing irreversible happens without a confirmation. A change that breaks one starts as an issue, not as code.
- **No values of your install in the code.** No hosts, addresses, people, products or keywords. Settings go into the environment (`.env.example`) or the app's settings, and test data uses made-up names.
- **Outbound connections.** The app contacts only the hosts in the README's [Your data stays yours](README.md#your-data-stays-yours) table and in `outbound-hosts.json`. A change that adds one adds a row there and a way to turn it off. Usage statistics, analytics and phone-home are not accepted.
- **Not sure?** Open an issue first.

## Getting started

```bash
git clone https://github.com/YOUR_USERNAME/parallax-aio.git parallax && cd parallax
npm install
cp .env.example .env.local        # fill in the sign-in and database settings
docker compose up -d db
npx prisma migrate dev
npm run dev
```

The store collector is a separate package: `cd collectors/app-store && npm install && npm test`.

## Making a change

1. Branch from `main`.
2. Make the change, with a test that fails without it. Use the cheapest test that can fail: a unit test for logic, real SQL on PGlite for database code, and a browser at 1200 and 1440 px for a layout rule.
3. Check: `npx tsc --noEmit`, `npx eslint <changed files>`, `npx vitest run --pool=forks --maxWorkers=4`, and `npm test` in `collectors/app-store` if you touched it.
4. Open a pull request. Say what changed and why, and what you tested.

Keep pull requests small: one fix or one feature each.

## How a pull request gets in

The maintainers develop Parallax in their own repository and publish each release here as one commit. When a pull request is accepted, it is carried into that repository with your authorship (`Co-authored-by`). It ships with the next release, and the pull request is closed with a link to it. You may therefore see your pull request closed rather than merged here: it is in.

## Reporting issues

Use [GitHub Issues](https://github.com/omicron-soft/parallax-aio/issues). Search first. Give the steps, what you expected and what happened, and which store and country.

## License

By contributing, you agree that your contributions are licensed under the MIT License.
