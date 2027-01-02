# The template chassis

A fork of this template owns its app: its services, its schema, its pages.
The chassis is what every fork shares with the template: the toolchain, the
gates, how the server is put together and how people sign in. When the
template's chassis changes (a quickdraw release, a new gate, a security
fix), each fork brings the change over. This page is the checklist for that
sync. `init-fork.sh` leaves it as it is, so a fork has it too.

## Compare a fork with the template

Add the template as a remote once:

```bash
git remote add template https://github.com/fitzzero/quickdraw-starter.git
```

At each sync, fetch it and list the chassis files that differ, then read
each one's diff:

```bash
git fetch template dev
git diff --stat template/dev..HEAD -- package.json 'apps/*/package.json' \
  'packages/*/package.json' turbo.json 'packages/*/turbo.json' knip.json \
  .oxlintrc.json tsconfig.json 'apps/*/tsconfig*.json' \
  'packages/*/tsconfig.json' .github/dependabot.yml .gitignore .dockerignore \
  apps/api/Dockerfile apps/web/Dockerfile .husky scripts/load-env.sh \
  apps/api/src/quickdraw.ts apps/api/src/app.ts apps/api/src/index.ts \
  packages/db/src/index.ts apps/api/src/mcp-server.ts apps/web/next.config.mjs apps/web/src/lib/auth.ts \
  apps/web-experimental/scripts apps/web-cloudflare apps/browser-tests eslint-plugin-project \
  packages/db/src/testing.ts \
  .github/workflows/ci.yml .github/workflows/advisories.yml \
  .github/workflows/deploy.yml scripts/deploy-places.sh scripts/deploy-addresses.sh \
  pm2.config.cjs .github/workflows/quickdraw-upgrade.yml .claude
git diff template/dev..HEAD -- <path>
```

Then read the template's `CHANGELOG.md` entries since the last sync
(`git show template/dev:CHANGELOG.md`): they also name what changed outside the
chassis (a migration, a service's new behavior, a page's fix), which a fork
brings over too where it kept that code. For the first sync, that's since the day
the fork was made, which is the first entry in its own `CHANGELOG.md`.

Read each difference against the table below. A difference in a
must-match part is a change to bring over; a difference in a part the
fork owns is the fork's own. These differences are in every fork:

- `init-fork.sh` renamed the app, its databases and, when asked, its
  package scope (`@project`) and the API's port. Keep the fork's names
  when you bring a change over.
- It also leaves out what is only the template's own: the blocks marked
  `quickdraw-template`, what tries new apps (`scripts/try-fork.sh`,
  `scripts/left-behind.mjs`, `.github/workflows/new-app.yml`), and the two files
  that Conveyor wrote for the template's repository. A fork from before 29
  December 2026 still has the last two and can delete them, unless Conveyor has
  written them anew for it.
- A fork calls quickdraw's workflows at `@main`, which is what is released. The
  template calls `app-ci.yml` and `app-advisories.yml` at `@dev`, to try a
  change to them first. Keep `@main`.
- A fork made with one of `init-fork.sh`'s carve-out options lacks the
  blocks it removed: in the diff they are lines of the template the fork
  does not have. Leave them out. The web app that quickdraw-ui draws
  (`apps/web-experimental`, and the blocks marked `quickdraw-experimental`)
  is missing in every fork that was made with `--standard-only`, and in those
  from before 29 December 2026 that were made without `--with-experimental`.
- A carve-out also rewrites JSON the table lists: `.oxlintrc.json` comes
  back without its comments, `knip.json` loses the removed workspaces and
  patterns and may gain an `ignoreDependencies` entry, and the manifests
  and `turbo.json` lose the removed scripts, dependencies and tasks. Without
  the game, `auditIgnore` in `package.json` loses the Discord SDK's entry. Keep
  those edits: the fork's gates pass with them.

## The chassis files

| Path                                                          | Must match                                                                                                                                                                                                                                                        | The fork owns                                                            |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `package.json` (the root's)                                   | the gate scripts (`check`, `check:ci`, `lint`, `knip`, `test`, `test:browser`, `audit`, `format:check`, `docs:check`), `overrides`, `auditIgnore`, `engines`, `packageManager` and the toolchain's versions                                                       | its name, the dependencies it adds and the advisories it ignores         |
| each workspace's `package.json`                               | `lint` and `lint:fix` with `--type-aware` (type-aware lint is this flag, not a setting of `.oxlintrc.json`), the web app's `typecheck` (`next typegen` first: `next-env.d.ts` is generated and ignored, never committed), and the test lanes' scripts             | its name, the dependencies it adds                                       |
| `turbo.json`, `packages/db/turbo.json`                        | the task graph: `^build` before `lint` and `typecheck`, `db:generate` before the database's tasks                                                                                                                                                                 | the tasks it adds                                                        |
| `knip.json`                                                   | the entry and project patterns of the template's workspaces                                                                                                                                                                                                       | the workspaces it adds                                                   |
| `.oxlintrc.json`                                              | the `@fitzzero/quickdraw-lint` base, the type-aware rules and their options, the template's overrides                                                                                                                                                             | the overrides it adds                                                    |
| `tsconfig.json`, the root's and each workspace's              | the strict compiler options                                                                                                                                                                                                                                       | the paths it adds                                                        |
| `.github/dependabot.yml`                                      | the schedule, the one group, and what it ignores: every major version, quickdraw-core and what goes with it, the chassis's own tools (oxlint, oxlint-tsgolint, oxfmt, knip, conveyor-skills), and what quickdraw and OpenTelemetry 2.x don't accept               | the packages it ignores besides                                          |
| `.gitignore`                                                  | the patterns for environment files and for keys                                                                                                                                                                                                                   | the patterns it adds                                                     |
| `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.dockerignore` | the stages, the pinned `bun` and `turbo`, the `node` user and the health check                                                                                                                                                                                    | none                                                                     |
| `.husky/`, `scripts/load-env.sh`                              | the hooks and the env layering                                                                                                                                                                                                                                    | none                                                                     |
| `apps/api/src/quickdraw.ts`                                   | the one `initQuickdraw`, `AppPrincipal`, `userPrincipal` and the kinds of principal                                                                                                                                                                               | the context fields it adds                                               |
| `apps/api/src/app.ts`                                         | that `defineApp` puts the server together, `loadPrincipal`, `successPath: "/"`, the origins of a pod's previews, and what `mcp` keeps from an agent                                                                                                               | its name, its ways to sign in, its routes and its own settings           |
| `packages/db/src/index.ts`                                    | that `openDatabase` opens the database, with its two clients                                                                                                                                                                                                      | none                                                                     |
| `apps/web/src/lib/auth.ts`                                    | the web's sign-in routes and session check                                                                                                                                                                                                                        | none                                                                     |
| `apps/api/src/index.ts`, `apps/api/src/mcp-server.ts`         | that they only start the app                                                                                                                                                                                                                                      | none                                                                     |
| `apps/web/next.config.mjs`                                    | the security headers, the CSP (Report-Only, but for `frame-ancestors`), the policy of `/sw.js`, `experimental.agentUpgrade: false`, that a server starts without the pages another one kept, and, with two web apps, which one it sends and what a cache may keep | the sources its pages need (`img-src` for its avatar hosts)              |
| `apps/web/public/sw.js`                                       | the two lines that load quickdraw's service worker from the API                                                                                                                                                                                                   | what it adds below them                                                  |
| `apps/web-experimental/`, in a fork that kept it              | `scripts/`, the choice between the two apps in `src/ours.ts`, and the version of quickdraw-ui, the same in each `package.json` that names it: Dependabot brings its patches, and `ui:update` all others                                                           | its pages, and the addresses in `src/ours.ts` and `scripts/policy.ts`    |
| `apps/web-cloudflare/`                                        | the settings, the scripts, `worker.ts` and `alone/`: a route and no custom domain, no "!" in `run_worker_first`, and the words about a token's rights                                                                                                             | the Worker's name, and the bindings it adds                              |
| `apps/browser-tests/`                                         | the settings on quickdraw's `browserTests`, the fixtures over its `browserTest`, the steps and the reporter, with the database they open (`packages/db/src/testing.ts`) and the lint rule `project/by-role-and-name`                                              | the tests of its own pages, and its lists in `apps.ts`                   |
| `.github/workflows/ci.yml`                                    | the call of quickdraw's `app-ci.yml`, with every gate: the secret scan, the audit, migration drift, format, lint, typecheck, the link checks, knip, `docs:check`, the build, the images, the tests and the browser tests, and the job `alone` (quickdraw-ui app)  | the jobs it adds, and the call's inputs                                  |
| `.github/workflows/advisories.yml`                            | the call of quickdraw's `app-advisories.yml`: the daily audit of `dev` and the issue it keeps                                                                                                                                                                     | the hour it runs                                                         |
| `.github/workflows/quickdraw-upgrade.yml`                     | the call of quickdraw's own workflow, every day                                                                                                                                                                                                                   | the hour it runs, and whether a patch merges by itself (`merge-patches`) |
| `.github/workflows/deploy.yml`                                | the `security-scan` job, and every deploy job's `needs` on it and on `places`; the web app after the API                                                                                                                                                          | its targets: the service names, regions, secrets and the database        |
| `scripts/deploy-*.sh`, `pm2.config.cjs`                       | that nothing deploys without a name of its place, the refusal of addresses that nobody finds, production under `NODE_ENV=production`                                                                                                                              | the places it adds, its ports                                            |
| `.claude/`                                                    | the linked rules and skills (`quickdraw-skills link`, `conveyor-skills link`), and `paths:` frontmatter on every rules file                                                                                                                                       | its own rules and skills                                                 |

The fork owns the rest: the services (`apps/api/src/services/`), the
contracts and types (`packages/shared/src/`), the schema and its
migrations, the web app's pages and components, `docs/api/` (generated by
`bun run docs:generate`), `README.md` and `apps/api/env.cloudrun.yaml`. A
sync brings over only what a `CHANGELOG.md` entry names there.

## After a sync

Run the gates the template's CI runs:

```bash
bun install
bun run audit && bun run check:ci && bun run test && bun run build && bun run test:browser
bun run build:cloudflare && bun run test:cloudflare
bun run test:alone && bun run test:alone-cloudflare   # in a fork that kept the quickdraw-ui app
```
