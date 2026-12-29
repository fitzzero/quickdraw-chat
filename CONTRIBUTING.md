# Contributing

## Branches

- Open pull requests against **`dev`**. It is the integration branch, and CI
  runs on every push and pull request that targets it.
- **`main`** is the deploy branch. A merge into `main` deploys to production
  through `.github/workflows/deploy.yml`, as soon as the project has switched that
  on ([DEPLOYMENT.md](DEPLOYMENT.md)). Never target it directly.
- Conveyor agents work on branches named `conveyor/<card-slug>` and follow the
  same rule.

## Before you push

```bash
bun run check:ci && bun run test
```

`check:ci` runs everything CI's `lint-and-typecheck` job runs: `check`
(formatting, the skill links, lint and typecheck), `knip` (unused files,
exports and dependencies) and `docs:check` (`docs/api` is up to date). `test`
runs the unit and integration lanes.
A husky pre-push hook runs `check` for you, but not `knip`, `docs:check` or
the tests — run them yourself.

A change to a web app, or to what its pages read and write, also runs
`bun run test:browser`: every page in a real Chromium, on a desk and a phone
(`bun run --cwd apps/browser-tests playwright:install` once). CI runs it too.

<!-- ── quickdraw-game:start ── -->

It plays the game as well, so a change to the game client or its netcode runs
it too: two pages in one world, through an API restart, then in a party.

<!-- ── quickdraw-game:end ── -->

Always use `bun run <script>`, never bare `bun <script>`. Bare `bun test` and
`bun build` invoke bun's own tools instead of the package.json scripts.

<!-- ── quickdraw-template:start ── -->

## What a new app gets

People make apps of their own from this template, with or without the game, the
catalog and the quickdraw-ui app. `scripts/try-fork.sh` makes one in a folder of
its own and checks it, with the same options as `init-fork.sh`:

```bash
scripts/try-fork.sh /tmp/no-game --without-game
```

CI does that for four kinds of app (`.github/workflows/new-app.yml`): on a pull
request that changes a file with markers, a `package.json` or the scripts that
make a new app, and once a day on `dev`. When it fails, something is in the
wrong place:

- What belongs to one part stands between that part's markers, or in the list of
  paths in its `scripts/strip-*.mjs`.
- What is only about this template itself stands between the markers
  `quickdraw-template`, or `init-fork.sh` deletes it.
- Any other sentence has to be true in every new app. `scripts/left-behind.mjs`
  finds the ones that name a file, a folder or a script that isn't there.

<!-- ── quickdraw-template:end ── -->

## Where to read next

- [CLAUDE.md](CLAUDE.md) — project context, commands, and pointers into
  `.claude/rules/`
- [docs/conveyor-setup.md](docs/conveyor-setup.md) — connecting a fork to
  Conveyor end to end
- [DEPLOYMENT.md](DEPLOYMENT.md) — production deploys
