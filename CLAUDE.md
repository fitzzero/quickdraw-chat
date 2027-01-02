# Quickdraw Starter — Project Context

Quickdraw Starter is a real-time chat application built on
`@fitzzero/quickdraw-core` 5.0 (typed real-time services: contracts,
`qd.defineService` with declared access and row policies, tracked Prisma
writes that keep live entities and collections current, kits, and a typed
React client). It has a worked example of each part of a 5.0 app: live lists as
collections (a chat's messages, each user's chats through a membership
table), the three row-policy shapes (owner, JSON access list, membership
table), the read/write, sharing and admin kits, the auth routes kit (OAuth
plus a development mock sign-in), an MCP server, integration tests on
PGlite with access matrices, an access snapshot and budgets, CI/CD, and
conveyor-ready devcontainer config.

<!-- ── quickdraw-template:start ── -->

It is a template: new projects are made from it with `scripts/init-fork.sh`, and
`scripts/try-fork.sh` makes one and checks it. What no new project keeps stands
between the markers `quickdraw-template`, as this paragraph does.

<!-- ── quickdraw-template:end ── -->

## Repository Structure

```
quickdraw-starter/
├── apps/
│   ├── api/          # Express + quickdraw server (Socket.IO, HTTP, MCP)
│   ├── browser-tests/ # The web apps in a real browser, page by page (Playwright)
<!-- ── quickdraw-game:start ── -->
│   ├── bench-web/    # The netcode bench's browser tier, and bench:play
<!-- ── quickdraw-game:end ── -->
<!-- ── quickdraw-experimental:start ── -->
│   ├── web-experimental/ # The web app that everybody gets, drawn by quickdraw-ui; web sends its files
<!-- ── quickdraw-experimental:end ── -->
│   ├── web-cloudflare/ # The web app as a Cloudflare Worker, made out of web's build
│   └── web/          # Next.js frontend (MUI) on the typed client
├── packages/
│   ├── db/           # Prisma schema, migrations, tracked client (@project/db)
<!-- ── quickdraw-game:start ── -->
│   ├── bench/        # Netcode benchmark scenarios + scoring (@project/bench)
<!-- ── quickdraw-game:end ── -->
│   └── shared/       # Contracts + named types (@project/shared)
├── docs/api/         # API reference, generated from the contracts and services
└── eslint-plugin-project/   # Repo-local lint rules
```

## Development Commands

> **Important:** Always use `bun run <script>`, never bare `bun <script>`.
> Bare commands like `bun test` and `bun build` invoke bun's built-in tools
> instead of the package.json scripts (which route through turbo).

```bash
# Run (from root)
bun run dev           # API (4000) + web (3000) dev servers, env via load-env.sh
# ── quickdraw-experimental:start ──
#                       localhost:3000 is the app that quickdraw-ui draws; one press changes to
#                       the standard one. A change in either is on the open page by itself
bun run dev:alone     # API (4000) + the quickdraw-ui app alone (3000), without Next.js
# ── quickdraw-experimental:end ──
bun run reset:dev     # Clean slate: ff-only to origin/dev (RESET_BRANCH overrides), clear caches, reinstall, rebuild, migrate + seed
bun run build         # Build all packages
bun run test          # All tests (unit + integration)
bun run test:unit     # Unit tests only (no database)
bun run test:int      # Integration tests (PGlite locally, PostgreSQL in CI)
bun run test:browser  # Every page in a real browser, on a desk and a phone (-- -g "a test's name" for one)
bun run build:cloudflare # The web app for Cloudflare; test:cloudflare runs the browser tests about a server's answers there
# ── quickdraw-experimental:start ──
bun run build:alone   # The quickdraw-ui app without Next.js, in apps/web-experimental/dist; test:alone runs the same tests there, and test:alone-cloudflare on Cloudflare's server
# ── quickdraw-experimental:end ──
bun run lint          # Lint all packages (oxlint on @fitzzero/quickdraw-lint's template config, with type information, see .claude/rules/linting.md)
bun run typecheck     # Type-check all packages (tsgo)
bun run check         # formatting, skill links, lint and typecheck
bun run check:ci      # Everything CI's lint job runs: check, knip and docs:check
bun run knip          # Unused files, exports and dependencies in every workspace (knip.json)
bun run docs:generate # Regenerate docs/api from the contracts and services (quickdraw-docs); docs:check verifies it

# ── quickdraw-storybook:start ──
bun run storybook     # Component catalog on http://localhost:6106 (see docs/storybook.md)
bun run build-storybook # Static Storybook build (also a CI gate)
# ── quickdraw-storybook:end ──

# Database (from root)
bun run db:generate   # Regenerate Prisma client after schema changes
bun run db:migrate    # Create + apply a migration (required for schema changes; db:generate after it)
bun run db:seed       # Seed demo users (powers the mock OAuth login picker)
bun run db:studio     # Open Prisma Studio (from packages/db)

# Full quality check before committing
bun run check:ci && bun run test

# ── quickdraw-game:start ──
# Netcode benchmarks (see docs/netcode-bench.md)
bun run bench:netcode                      # headless Tier-1 scorecard (default scenario)
bun run bench:netcode -- --all --runs 3    # full sweep, median-of-3
bun run bench:compare <baseline> <candidate>
bun run bench:web                          # the browser tier on a desk: frame-time tails, long tasks, geometry builds, both GPU backends
bun run bench:play -- --url <game url>     # a guest session on a deployed instance, judged the same way
# ── quickdraw-game:end ──
```

First-time setup: `docker compose up -d --wait` (postgres) → `bun install` →
`bun run db:migrate && bun run db:seed` → `bun run dev` → sign in via
"Continue as demo user".

Claudespace/Conveyor pods boot via `scripts/claudespace-start.sh` — see the
"Claudespace pods" section of `docs/conveyor-prebake.md`. To connect a fork to
Conveyor from scratch, see `docs/conveyor-setup.md`; the branch contract (PRs
target `dev`, `main` deploys) is in `CONTRIBUTING.md`. What a fork keeps
aligned with the template (the toolchain, the gates, the server's and the
sign-in's wiring), and the command that compares the two, is in
`docs/template-chassis.md`.

## quickdraw 5.0 guidance

How to write against the framework ships in `@fitzzero/quickdraw-skills` and
is linked into `.claude/` by `quickdraw-skills link` (the `prepare` script;
CI checks the links): the rules `quickdraw-services.md`,
`quickdraw-access.md`, `quickdraw-client.md` and `quickdraw-testing.md`, and
the skills `quickdraw-new-service` (adding a service end to end),
`quickdraw-api-docs` (describes and the generated API docs) and
`quickdraw-migrate-v5`. They update with the package: never edit the links;
to change a rule for this app, replace its link with a copy. The framework's
README is `node_modules/@fitzzero/quickdraw-core/README.md` (installed in
each workspace package, e.g. `apps/api/node_modules/...`).

A spot where the framework fell short is marked
`// quickdraw-5.0 finding: ...` beside the smallest workaround; when a
quickdraw release fixes one, remove the workaround and its marker together.

## Domain-Specific Context

This app's own patterns are in `.claude/rules/`, scoped by path, so they load
when you work on matching files, beside the linked framework rules:

- `service-architecture.md`: contracts and services, the services as examples
- `api-conventions.md`: the server, its three transports, REST routes
- `auth.md` and `dev-auth.md`: sign-in, sessions, grants; development sign-in
- `database-patterns.md`: Prisma, migrations, tracked and untracked clients
- `client-patterns.md`: the web app on the typed client
- `testing-patterns.md`: the test app, access matrices and the snapshot, budgets
- `linting.md` and `security.md`
- `web-cloudflare.md`: the web app on Cloudflare (`DEPLOY_WEB=cloudflare`)
<!-- ── quickdraw-game:start ── -->
- `game-patterns.md`: the realtime game, its web client and host mode
  (another renderer than PixiJS: `docs/game-renderer.md`)
  <!-- ── quickdraw-game:end ── -->
  <!-- ── quickdraw-storybook:start ── -->
- `storybook.md`: stories on the mock client
  <!-- ── quickdraw-storybook:end ── -->
  <!-- ── quickdraw-experimental:start ── -->
- `web-experimental.md`: the web app that everybody gets, drawn by quickdraw-ui
<!-- ── quickdraw-experimental:end ── -->
