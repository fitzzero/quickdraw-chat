# Contributing

## Branches

- Open pull requests against **`dev`**. It is the integration branch, and CI
  runs on every push and pull request that targets it.
- **`main`** is the deploy branch. A merge into `main` deploys to production
  through `.github/workflows/deploy.yml`. Never target it directly.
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

## Where to read next

- [CLAUDE.md](CLAUDE.md) — project context, commands, and pointers into
  `.claude/rules/`
- [docs/conveyor-setup.md](docs/conveyor-setup.md) — connecting a fork to
  Conveyor end to end
- [DEPLOYMENT.md](DEPLOYMENT.md) — production deploys
