<p align="center">
  <img src="apps/web/public/logo.png" width="140" alt="Quickdraw logo" />
</p>

<h1 align="center">Quickdraw</h1>

<p align="center">
<!-- ── quickdraw-template:start ── -->
  <strong>The realtime fullstack starter for <a href="https://github.com/fitzzero/quickdraw">@fitzzero/quickdraw-core</a></strong><br />
<!-- ── quickdraw-template:end ── -->
  Typed realtime services, access policies on every row, and a full auth suite — already wired together.
<!-- ── quickdraw-game:start ── -->
  Plus a multiplayer game foundation.
<!-- ── quickdraw-game:end ── -->
</p>

<!-- ── quickdraw-template:start ── -->

<p align="center">
  <a href="https://quickdraw.techtree.gg"><strong>▶ See it live → quickdraw.techtree.gg</strong></a>
</p>

<!-- ── quickdraw-template:end ── -->

<p align="center">
  <a href="https://github.com/fitzzero/quickdraw-starter/actions/workflows/ci.yml"><img src="https://github.com/fitzzero/quickdraw-starter/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@fitzzero/quickdraw-core"><img src="https://img.shields.io/npm/v/%40fitzzero%2Fquickdraw-core?label=quickdraw-core&color=7c4dff" alt="quickdraw-core version" /></a>
  <img src="https://img.shields.io/badge/license-MIT-7aa2f7" alt="MIT license" />
</p>

---

<!-- ── quickdraw-template:start ── -->

This repo is three things at once:

1. **A production-ready template** — fork it, run one script, and start on the interesting part of your app.
2. **The reference implementation** of quickdraw 5.0: contracts, services with declared access, tracked writes, **collections**, kits, the realtime kit, the auth routes kit and the typed client.
3. **A working demo** — a realtime chat app on one typed API. [See it live.](https://quickdraw.techtree.gg)
   <!-- ── quickdraw-game:start ── -->
   The demo also ships a multiplayer snake game on that same API, drawn in the page.
   [Play it.](https://quickdraw.techtree.gg/game)
   <!-- ── quickdraw-game:end ── -->

<!-- ── quickdraw-template:end ── -->

## Live lists in one declaration

A **collection** is "the rows of one scope", declared once in the contract.
Writes go through the tracked Prisma client, and the server derives what
each subscriber's list must change: live deltas, pagination, resuming after
a reconnect, and access, with no hand-sent events, no refetching and no
client merge code.

```typescript
// packages/shared/src/contracts/message.ts — a chat's history
collections: {
  byChat: {
    scope: "chatId",
    item: "withAuthor", // a projection: the message with its author's profile
    order: [["createdAt", "desc"], ["id", "desc"]],
    limit: 50,
  },
},

// apps/api/src/services/message/index.ts — who may open a scope: Read on the chat
collections: { byChat: { anchor: chatContract } },
```

```tsx
// apps/web/src/components/chat/ChatWindow.tsx — the whole client
const { items, hasMore, loadMore } = qd.messageService.byChat.useCollection(chatId);
```

Both scope shapes are in here, end to end:

| Collection                | Scope                                                 | Shows off                                                                                                                                                                                                                             |
| ------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `messageService` `byChat` | a chat id (a column of the row)                       | Deltas from every `postMessage` and delete; `loadMore` pages back through the history; the scope is opened by Read on the chat (`anchor`)                                                                                             |
| `chatService` `myChats`   | **a user id**, through the `ChatMember` table (`via`) | One chat fans out to every member's list; an invite or removal adds or removes it, and writes the chat's `memberCount` column, which keeps each list's count live; ordered by `Chat.lastMessageAt`, which every message keeps current |

## What you get

- **Typed realtime services** — a contract per service in `packages/shared` (Zod schemas, methods, collections, events), implemented once with `qd.defineService` and consumed through a typed client (`qd.chatService.createChat.useMutation()`) on TanStack Query. One server answers over Socket.IO, HTTP and MCP.
<!-- ── quickdraw-experimental:start ── -->
- **Two web apps at the same addresses** — everybody gets the one that [quickdraw-ui](https://github.com/fitzzero/quickdraw-ui) draws, which needs no React. One press changes to the standard one, with Next.js and Material UI, and one press changes back. Both run on the same server, session and live data.
- **Pages that run only their own scripts** — each page of the quickdraw-ui app tells the browser which scripts are its own, and the browser refuses all others: a strict Content Security Policy, enforced on every server. The build writes it, so nobody keeps a list.
<!-- ── quickdraw-experimental:end ── -->
- **Live data from tracked writes** — handlers write through the tracked Prisma client, and quickdraw sends entity frames and collection deltas to whoever may see them: no emits, no invalidation by hand.
- **Access on every row** — each method declares who may call it (`"authenticated"`, `{ entry: "Moderate" }`, a service-wide grant, ...) and each service a row policy, shown in all three shapes: an owner column (`pushService`), a JSON access list (`documentService`) and a membership table (`chatService`), plus public profiles (`everyone("Read")`). The same policy decides calls, subscriptions, collections and lists, and fails closed.
- **Kits instead of boilerplate** — the read/write, sharing and admin kits implement documents entirely; every service gets a generic admin screen at `/admin` (grants included) for free.
<!-- ── quickdraw-game:start ── -->
- **A multiplayer game foundation** _(optional — carve it out in one command)_ — a TypeScript client in the page (the shared netcode core under a PixiJS renderer), a 40 Hz input channel gated on the world's room, a volatile snapshot stream, client-side prediction + reconciliation, snapshot interpolation, server-side NPCs, guest play, live leaderboards, party worlds a player's browser hosts over peer links, and React overlays driving the same typed API as the game client.
<!-- ── quickdraw-game:end ── -->
- **Auth, all of it** — quickdraw's auth routes kit over the app's `Session` table: Google, Discord and GitHub OAuth, revocable sessions in an httpOnly cookie, a **mock OAuth** provider for zero-credential local dev, and development credentials for tools. Development sign-in refuses to run in production.
<!-- ── quickdraw-game:start ── -->
- **Game sign-in** — guest sessions for anonymous play, a Discord Activity embed, and development credentials for the netcode bench's bots.
<!-- ── quickdraw-game:end ── -->
- **MCP server** — every service method served as an MCP tool over stdio (`.mcp.json` wired for Claude Code), with the same access checks as the web app.
- **Tests that pin behavior** — the integration suites run on in-memory PGlite locally (no PostgreSQL, seconds) and real PostgreSQL in CI, with an access matrix per service, a committed snapshot of who may call each method and open each row and list, live-delta tests over real sockets, component tests against the real server, and committed query budgets for the hot paths.
- **CI/CD included** — migration drift checks, lint/typecheck/build, sharded tests, the API reference checked against the contracts, and a parameterized deploy workflow (TruffleHog → migrate → the API on Cloud Run → the web app there, or on Cloudflare) that deploys only what you switch on.
- **Guardrails for humans & agents** — oxlint on `@fitzzero/quickdraw-lint`'s template config (untracked writes, unbounded reads, raw sockets, removed APIs, ...), oxfmt, tsgo, turbo, bun; quickdraw's agent rules and skills linked into `.claude/` beside this app's own path-scoped rules.

## Quick Start

You need [Docker](https://docs.docker.com/get-started/get-docker/), [Bun](https://bun.sh)
1.3 or newer and [Node.js](https://nodejs.org) 24 or newer. The web app runs at
http://localhost:3000, the API at http://localhost:4000, and PostgreSQL at port 5432.

```bash
git clone https://github.com/fitzzero/quickdraw-starter quickdraw-starter && cd quickdraw-starter

# PostgreSQL. To use one of your own, put its address into .env.local instead:
# DATABASE_URL=postgresql://user:password@localhost:5432/quickdraw_chat
# And make the database there in which Prisma tries each migration first:
# psql postgresql://user:password@localhost:5432/postgres -c "CREATE DATABASE quickdraw_chat_shadow"
docker compose up -d --wait

bun install
bun run db:migrate  # makes the tables
bun run db:seed     # three demo users, and a chat of theirs
bun run dev         # the first time, it takes up to a minute
```

1. Open http://localhost:3000, and press **Sign In**, then **Continue as demo user**.
   Pick one of the three: admin@demo.local may do everything, also at
   http://localhost:3000/admin. No OAuth credentials are needed for that.
2. Open **Chats**, then **Welcome 👋**, and write something.
3. In a private window, sign in as another one of the three. What one of them
   writes, the other one sees at once.

Ctrl+C stops the app. `docker compose down` stops the database, and keeps what's in it.

## Using as Template

```bash
# 1. Clone (or use GitHub's "Use this template" / `tel project new`, and clone that)
git clone https://github.com/fitzzero/quickdraw-starter my-new-project
cd my-new-project

# 2. Point it at a new, empty repository of your own, so that the next step
#    puts its address where the template's is
git remote set-url origin <your-repository>  # not after "Use this template"

# 3. One-shot initialize: renames databases, titles, deploy service name,
#    devcontainer, optional backend port and @scope — then deletes itself
./scripts/init-fork.sh my-new-project 4010
# options: ./scripts/init-fork.sh <app-name> [backend-port] [--scope @myorg] [--without-game]
# ── quickdraw-storybook:start ──
#          [--without-storybook]
# ── quickdraw-storybook:end ──
# ── quickdraw-experimental:start ──
#          [--standard-only]
# ── quickdraw-experimental:end ──

# 4. Push it there, and to the branch `dev`, also if that exists: pull requests
#    and upgrades go into it (if git refuses the second push: docs/upgrades.md)
git add -A && git commit -m 'chore: initialize from template'
git push origin main && git push origin main:dev

# 5. On GitHub: Settings → Actions → General → Workflow permissions, turn on
#    "Allow GitHub Actions to create and approve pull requests"
```

Then start it as in the Quick Start above.

The script rewrites the app's identity and leaves out what is only about this
template: its changelog, for instance. Framework references
(`@fitzzero/quickdraw-core`, `QuickdrawProvider`, …) are untouched.

**Upgrades come by themselves:** each day a workflow of quickdraw's own, from
the `main` of its repository, looks for a new quickdraw version. It has write
access to your repository, opens the upgrade as a pull request into `dev`, and
merges a patch release by itself on green CI. Steps 4 and 5 are for it.
[docs/upgrades.md](docs/upgrades.md) says what else comes, and how to turn it
off.

**Staying aligned:** [docs/template-chassis.md](docs/template-chassis.md)
is the sync checklist for a fork: the command that compares it with the
template, and which files must match.

<!-- ── quickdraw-game:start ── -->

**Not building a game?** `--without-game` removes the entire game foundation
(the game client, gameService, definitionService, Discord Activity, guest sign-in,
scores, the netcode bench) along marked seams, regenerates the API
reference, then verifies the carve-out builds, lints, typechecks and tests
clean.

<!-- ── quickdraw-game:end ── -->

<!-- ── quickdraw-storybook:start ── -->

**No component catalog?** `--without-storybook` removes Storybook (config,
stories, docs, the CI step) the same way.

<!-- ── quickdraw-storybook:end ── -->

<!-- ── quickdraw-experimental:start ── -->

**Only one web app?** A new app starts with both: `apps/web-experimental`, which
quickdraw-ui draws and everybody gets, and `apps/web`, the standard one, one press
away. `--standard-only` removes the first one and its boards the same way. Later,
`node scripts/strip-experimental.mjs` still does.

With both, `bun run --cwd apps/web-experimental ui:update` takes a newer
quickdraw-ui, and runs the tests that are about it. Its patches come by themselves,
once a month ([docs/upgrades.md](docs/upgrades.md)).

<!-- ── quickdraw-experimental:end ── -->

### Set up without Conveyor compute

If this repo was generated by [Conveyor](https://conveyor.rallycryapp.com)'s
project wizard but you skipped compute setup (no agent to run the rename for
you), initialize it manually:

```bash
git clone <your-new-repo> && cd <your-new-repo>
./scripts/init-fork.sh <your-project-name>
git add -A && git commit -m 'chore: initialize from template' && git push
git push origin HEAD:dev  # the pull requests go there; also if dev exists, it has the old names
```

Turn on the GitHub setting of step 5 above, then follow the Quick Start. Your Conveyor board works against the repo
either way — the rename just fixes package/database/display names.

**What's already configured:** strict linting (quickdraw-lint's template
config plus a local custom-rule plugin), unit/integration test lanes, CI with
migration drift checks, a parameterized deploy workflow (Cloud Run, Cloudflare),
Dockerfiles, mock OAuth dev login, Claude Code rules + hooks, quickdraw's
agent rules and skills (`@fitzzero/quickdraw-skills`) and the shared
Conveyor workflow skills (`@rallycry/conveyor-skills`), both symlinked into
`.claude/` and refreshed on every install by the `prepare` script, and a
conveyor-ready devcontainer (`.devcontainer/conveyor/`) so the repo passes
conveyor's project readiness checks immediately.

**Connecting a fork to Conveyor:**
[docs/conveyor-setup.md](docs/conveyor-setup.md) is the end-to-end journey —
project creation, the two Compute commands, MCP hookup for a local Claude
session, prebake, and the branch contract.

**Faster agent boots (optional):** Conveyor can prebake the agent image via a
GitHub Actions workflow it generates and commits for you — no GCP account
needed, and it can run on your own self-hosted runner. Nothing to implement in
this repo: flip it on in Conveyor's project settings when you want it. See
[docs/conveyor-prebake.md](docs/conveyor-prebake.md) for what gets generated
vs configured, plus a minimal shape illustration of the workflow.

## Project Structure

```
.
├── apps/
│   ├── api/              # Express + the quickdraw server (Socket.IO, HTTP, MCP)
│   │   └── src/
│   │       ├── services/     # One directory per service (qd.defineService)
│   │       ├── auth/         # The auth routes kit's wiring: providers, sessions, grants
│   │       └── __tests__/    # Integration tests, factories, budgets
│   ├── browser-tests/    # The web apps in a real browser, page by page (Playwright)
<!-- ── quickdraw-game:start ── -->
│   ├── bench-web/        # The netcode bench's browser tier, and bench:play
<!-- ── quickdraw-game:end ── -->
<!-- ── quickdraw-experimental:start ── -->
│   ├── web-experimental/ # The web app that everybody gets, drawn by quickdraw-ui; web sends its files
<!-- ── quickdraw-experimental:end ── -->
│   ├── web-cloudflare/   # The web app as a Cloudflare Worker, made out of web's build
│   └── web/              # Next.js frontend (MUI, dark-tokyo theme)
<!-- ── quickdraw-storybook:start ── -->
│       ├── .storybook/   # Component catalog config (bun run storybook, port 6106)
<!-- ── quickdraw-storybook:end ── -->
│       └── src/
│           ├── app/          # App router pages
│           ├── components/   # React components, grouped by feature
│           ├── hooks/        # UI hooks (server data comes from the typed client)
│           ├── lib/          # The typed client (`qd`), auth helpers
│           └── providers/    # QuickdrawProvider, ThemeProvider
├── packages/
│   ├── db/               # Prisma schema, migrations, tracked client, seed
<!-- ── quickdraw-game:start ── -->
│   ├── bench/            # Netcode benchmark scenarios + scoring
<!-- ── quickdraw-game:end ── -->
│   └── shared/           # Contracts (one per service) and named types
├── docs/                 # API reference (generated), what is slow (observability.md), upgrades, PWA, Conveyor guides
├── .claude/              # Claude Code rules + hooks; quickdraw's rules and skills (linked)
├── .devcontainer/conveyor/ # Conveyor agent devcontainer (codespace-ready)
└── .github/workflows/    # ci.yml, parameterized deploy.yml, the daily audit and upgrades
```

## Services

| Service           | Purpose                              | Row policy                                        | Collections                         |
| ----------------- | ------------------------------------ | ------------------------------------------------- | ----------------------------------- |
| `userService`     | Profiles, the signed-in user, grants | Owner of the row, plus `everyone("Read")`         | —                                   |
| `chatService`     | Chat rooms with membership           | Membership table (`members` over `ChatMember`)    | `myChats` (each member's list, via) |
| `messageService`  | Real-time messaging                  | Inherited from the chat, plus the author as owner | `byChat` (a chat's history)         |
| `documentService` | Documents shared with others         | JSON access list (`jsonAcl`) plus the owner       | —                                   |
| `pushService`     | Web Push subscriptions (PWA)         | Owner of the row                                  | —                                   |

Every service also has the admin kit's methods (the `/admin` screens). The
API reference, generated from the contracts and the services (who may call
each method, the row policies, the field levels), is
[docs/api](docs/api/README.md) (`bun run docs:generate`).

<!-- ── quickdraw-experimental:start ── -->

The app that quickdraw-ui draws brings two more. `boardService` has drawings that people
and agents change together, live. A board is shared like a document. The list of
one's boards is at `/board`, and each board has an address of its own. `inputsService`
has what each person has chosen at `/inputs`: a page with every input there is, where each
one saves by itself, says what is wrong, and follows another window.

<!-- ── quickdraw-experimental:end ── -->

## MCP Server

`apps/api/src/mcp-server.ts` serves the service methods as MCP tools over
stdio (`startMcp`; `mcp` in `apps/api/src/app.ts` says which), through the same
dispatcher, validation and access checks as the web app, acting as
`MCP_USER_ID` with that user's grants, as an agent (`kind: "agent"`): the
methods only a person may call (`kinds: ["user"]`: push subscriptions,
deleting a chat, and creating, editing or deleting a user from the admin
screens) are no tools. The root `.mcp.json` registers it for
Claude Code — build once (`bun run build`), and the server runs through
`scripts/load-env.sh` so it sees the same database as `bun run dev`. Run it
manually with `bun run mcp` from `apps/api`.

<!-- ── quickdraw-experimental:start ── -->

Eight more tools let an agent draw on the boards of the person it works for, together
with whoever is there. With `board_new`, `board_read` and `board_change` it makes a
board, reads it, draws on it, and puts its pages in rows. `board_undo` takes back what it
has done last. `board_wait` answers when somebody has drawn and rests, or tells it
something, so nobody has to tell the agent when it's its turn. `board_point` shows a box.
People and agents talk in threads beside the drawing, with `board_say`, and `board_ask`
asks a short question there. When somebody answers that in the chat, it brings the answer
to the board. The tools call the running API, so `bun run dev` has to run, and everybody at
the board sees each change at once. Or they draw at a test site: somebody makes a key
there, at a board under "Agents", and puts its two lines into `.env.local`.

<!-- ── quickdraw-experimental:end ── -->

<!-- ── quickdraw-game:start ── -->

| Game service        | Purpose                                          | Access                                                        |
| ------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| `gameService`       | Multiplayer sim, high scores, the input channel  | Public reads and spectating; commands need a signed-in player |
| `definitionService` | Data-driven game content (tunables, live-edited) | Public reads, admin kit writes                                |

## Game Foundation

A working multiplayer game is in here: a TypeScript client drawn
in the page (`apps/web/src/game/`, at `/game`: the shared netcode core
under a PixiJS renderer) playing a slither-style snake in one global world,
with real netcode (client-side prediction + reconciliation, snapshot-buffer
interpolation on a world clock), server-side NPC snakes, party worlds a
player's browser hosts over peer links, guest sessions for anonymous play, a
public high-scores page (`/scores`), a DOM overlay HUD + game-server chat,
DB-driven tunables editable in the admin UI, and a Discord Activity entry at
`/discord`.

- Patterns: `.claude/rules/game-patterns.md` (methods, the channel, the
  stream and events; rooms and the ordering contract; host mode; sim
  purity) and `.claude/rules/client-patterns.md` (the game client's three
  layers: the shared netcode, the shell, the renderer behind one interface).
- **Another engine?** PixiJS is the default renderer; `docs/game-renderer.md`
  tells a fork how to bring its own (three.js, raw WebGL, canvas2D) by
  replacing one folder, and what it must keep.
- Game commands are ordinary quickdraw methods — a React button and the
  bench's bots call them identically; only tick-rate traffic uses the
  realtime kit's channel and stream. The pre-game dialog is the showcase:
  React drives the world the client renders, through the same typed API.
- The browser tests (`bun run test:browser`) play it in two real pages: one
  world, through an API restart, then a party a Node client hosts.
- **Not building a game?** `node scripts/strip-game.mjs` removes all of it. After
that, run `bun install`, `bun run docs:generate` and `bun run format`.
<!-- ── quickdraw-game:end ── -->

## Development

> Always use `bun run <script>` (never bare `bun <script>` — that invokes
> bun's built-ins instead of the turbo-routed package scripts).

```bash
# Development
bun run dev           # Start all apps in dev mode
# ── quickdraw-experimental:start ──
bun run dev:alone     # Only the quickdraw-ui app and the API: no Next.js
# ── quickdraw-experimental:end ──
bun run reset:dev     # Clean slate: ff-only update to origin/dev (RESET_BRANCH overrides), clear build caches, reinstall, rebuild, migrate + seed

# Building
bun run build         # Build all packages
bun run typecheck     # tsgo type check all packages

# ── quickdraw-storybook:start ──
# Component catalog (see docs/storybook.md)
bun run storybook        # Storybook on http://localhost:6106
bun run build-storybook  # Static build (also a CI gate)
# ── quickdraw-storybook:end ──

# ── quickdraw-experimental:start ──
# The app that quickdraw-ui draws has its own catalog, at /lab: every part and page in
# all its states, made of its drawings. A new state in a drawing is there by itself
# ── quickdraw-experimental:end ──

# Linting and formatting
bun run lint          # oxlint across all packages, with type information (quickdraw-lint's template config)
bun run lint:fix      # Fix lint issues (review the diff: a fix is a change like any other)
bun run format        # oxfmt auto-format
bun run format:check  # Check formatting
bun run check         # formatting, skill links, lint and typecheck
bun run check:ci      # Everything CI's lint job runs: check, knip and docs:check
bun run knip          # Unused files, exports and dependencies (knip.json)

# Testing
bun run test          # All tests (unit + integration)
bun run test:unit     # Unit tests only (no database)
bun run test:int      # Integration tests (PGlite locally, PostgreSQL when TEST_DATABASE_URL is set)
bun run test:browser  # Every page in a real browser, on a desk and a phone
bun run test:cloudflare # The web app as a Cloudflare Worker: the browser tests about what a server says
# ── quickdraw-experimental:start ──
bun run build:alone   # The quickdraw-ui app by itself, in apps/web-experimental/dist: no Next.js
bun run test:alone    # The same on quickdraw-ui's own server: the browser tests about what a server says
bun run test:alone-cloudflare # And on Cloudflare's server, with the small Worker in apps/web-cloudflare/alone
# ── quickdraw-experimental:end ──
bun run test:coverage # With coverage

# API reference
bun run docs:generate # Regenerate docs/api from the contracts and services (quickdraw-docs)
bun run docs:check    # Fail when docs/api is stale (CI)

# Database
bun run db:generate   # Generate Prisma client
bun run db:migrate    # Create + apply a migration (required for schema changes)
bun run db:seed       # Seed demo users/chat/document (idempotent)
```

### Tooling

| Tool   | Purpose                            |
| ------ | ---------------------------------- |
| Bun    | Package manager and script runner  |
| oxlint | Linting (replaces ESLint)          |
| oxfmt  | Formatting (replaces Prettier)     |
| tsgo   | Type checking (replaces tsc)       |
| Turbo  | Monorepo build orchestration       |
| Vitest | Testing (unit + integration lanes) |

<!-- ── quickdraw-experimental:start ── -->

### Changing a page

While `bun run dev` runs, a change is on the open page by itself, in both web apps. In the standard one, Next.js
does that. In the one that quickdraw-ui draws, nothing that you had open is lost either:

- **A drawing, a look or a screen** comes into the page as it is. What you have typed, opened and scrolled
  to stays.
- **Any other change** loads the page, and it goes on where you were. That takes about half a second.
- **A mistake in the code** is one line at the top of the page, with the file and the line. The page stays
  as it was until the next change that goes well.

`bun run dev:alone` does the same for the quickdraw-ui app by itself, at the same address. No Next.js runs then, so it
needs less memory, and the standard app isn't there.

What this needs from a new screen, and the two things that don't stay:
[`.claude/rules/web-experimental.md`](.claude/rules/web-experimental.md).

<!-- ── quickdraw-experimental:end ── -->

### Adding a New Service

Ask your agent to use the `quickdraw-new-service` skill (linked into
`.claude/skills/`), or follow its five steps by hand:

1. The contract in `packages/shared/src/contracts/<name>.ts`, added to the
   `contracts` map in `contracts/index.ts`.
2. The service in `apps/api/src/services/<name>/index.ts`
   (`qd.defineService(contract, { model, access, methods })`), added to the
   list in `apps/api/src/services/index.ts`.
3. A Prisma model and migration if it has rows (`bun run db:migrate`, then
   `bun run db:generate`: Prisma 7's `migrate dev` leaves the client as it was).
4. The web app's hooks: `qd.<name>.<member>` is typed already.
5. Its tests: an access matrix, a live-behavior test, budgets for hot
   methods, and a row in the access snapshot's `seed` and `rows` (commit
   the file its first local run rewrites); then `bun run docs:generate`.

See `.claude/rules/service-architecture.md` for this app's conventions.

## Environment

Layered loading via `scripts/load-env.sh` (used by `bun run dev` and db scripts):

1. `.env.infra` — checked-in dev defaults (DB URL, ports, URLs, dev flags)
2. optional secrets layer — commented hook for your secret manager
3. `.env.local` — your secrets & overrides, gitignored

See `env.example` for the secrets that belong in `.env.local`
(`JWT_SECRET`, `ENCRYPTION_KEY`, `ADMIN_EMAILS`, real OAuth credentials).
Real env vars (e.g. CI) always take precedence.

## Authentication

- **The auth routes kit**: `/auth/{provider}/start` and `/callback`,
  `/auth/providers`, `/auth/me`, `/auth/logout` and `/auth/logout-all`, over
  the app's `Session` table (`signIn` in `apps/api/src/app.ts`). A session is a JWT naming
  a revocable session row, carried in an httpOnly cookie (`__Host-session`
  over HTTPS) — the one credential for sockets, HTTP calls and REST routes,
  usable only from the web app's own origins; no token ever appears in a URL
  or in localStorage.
- **The login page offers what the API serves**: it asks the kit's
  `GET /auth/providers` (the client's `authProviders()`) and shows a button
  for each sign-in listed, by the name the API gives it (and says so when
  there is none), so a provider without credentials never shows a button
  that leads to a 404.
- **Mock OAuth (dev only)**: `ENABLE_MOCK_OAUTH=true` (default in `.env.infra`)
  serves a real OAuth code flow from the API itself with a seeded-user picker.
  Refused in production (the API will not boot with the flag set).
- **Google / Discord / GitHub OAuth**: set the client id and secret in `.env.local`;
a provider without credentials is left out, and one with only its id or only
its secret refuses to boot.
<!-- ── quickdraw-game:start ── -->
- **Guest sessions**: `POST /auth/guest` creates a real (marked `isGuest`)
  user and session so signed-out visitors can play the game.
- **Dev credentials**: `ENABLE_DEV_CREDENTIALS=true` lets the netcode bench's
bots (and tests) sign a socket in as a seeded user during development —
also refused in production.
<!-- ── quickdraw-game:end ── -->
- **Bootstrap admin**: list emails in `ADMIN_EMAILS` to auto-promote to Admin,
  once a sign-in provider verified the address (an unverified address is
  never stored: the user gets a `<id>@<provider>.local` placeholder).
- **Token encryption**: set `ENCRYPTION_KEY` (64-char hex) to encrypt stored
  OAuth tokens at rest (AES-256-GCM via core).

## Testing

Integration tests are dual-mode (see `.claude/rules/testing-patterns.md`):

- **Local (default)**: in-memory PGlite from a fingerprint-cached template —
  no PostgreSQL, full suite in seconds.
- **CI / real PostgreSQL**: set `TEST_DATABASE_URL`; each vitest worker gets
  its own database cloned from a migrated template DB.

`startTestApp()` (`apps/api/src/__tests__/utils/app.ts`) boots every service
on quickdraw's test server; call as a user with `app.as(user(userId))` or
over a real socket with `app.connect(user(userId))` (a principal carries its
kind, `"user"` or `"agent"`). Each service pins who may call each method
with `describeAccessMatrix`; one snapshot records every cell of every
service (`snapshotAccessMatrix`, `__access__/`), and the hot paths keep
committed budgets (`expectBudget`, `__budgets__/`). The web app's
integration test renders real pages against the same server
(`renderWithQuickdraw`).

## Production Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md). The short version: fill in the
placeholders in `.github/workflows/deploy.yml` + `apps/api/env.cloudrun.yaml`
(`CLIENT_URL`, `API_URL` and `ADMIN_EMAILS` there), create the GitHub/GCP
secrets it lists, and set the repository variables `DEPLOY_API` and
`DEPLOY_WEB` to `cloud-run`. Until then, a merge into `main` deploys nothing.
From then on each one does: TruffleHog scan → prisma migrate → the API → the
web app, both on Cloud Run. With `cloudflare` in `DEPLOY_WEB`, the web app goes
[to Cloudflare](DEPLOYMENT.md#the-web-app-on-cloudflare) instead. Prefer self-hosting? The Dockerfiles +
`docker-compose.yml` cover that path too, and `pm2.config.cjs` a server of your
own that fetches `main`.

## License

MIT
