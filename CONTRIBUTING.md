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

<!-- ── quickdraw-game:start ── -->

A change to the game client or its netcode also runs `bun run check:web`:
two real browser pages of the client against the bench server, through an
API restart, then a party (Playwright's Chromium, `bun run --cwd apps/api playwright:install` once). CI runs it too.

<!-- ── quickdraw-game:end ── -->

Always use `bun run <script>`, never bare `bun <script>`. Bare `bun test` and
`bun build` invoke bun's own tools instead of the package.json scripts.

## Where to read next

- [CLAUDE.md](CLAUDE.md) — project context, commands, and pointers into
  `.claude/rules/`
- [docs/conveyor-setup.md](docs/conveyor-setup.md) — connecting a fork to
  Conveyor end to end
- [DEPLOYMENT.md](DEPLOYMENT.md) — production deploys
