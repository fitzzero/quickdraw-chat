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
git remote add template https://github.com/fitzzero/quickdraw-chat.git
```

At each sync, fetch it and list the chassis files that differ, then read
each one's diff:

```bash
git fetch template dev
git diff --stat template/dev..HEAD -- package.json turbo.json knip.json \
  .oxlintrc.json tsconfig.json packages/db/turbo.json .dockerignore \
  apps/api/Dockerfile apps/web/Dockerfile .husky scripts/audit.sh \
  scripts/load-env.sh apps/api/src/quickdraw.ts apps/api/src/index.ts \
  apps/api/src/auth apps/api/src/mcp-server.ts .github/workflows/ci.yml .claude
git diff template/dev..HEAD -- <path>
```

Read each difference against the table below. A difference in a
must-match part is a change to bring over; a difference in a part the
fork owns is the fork's own. Two kinds of difference are in every fork:

- `init-fork.sh` renamed the app, its databases and, when asked, its
  package scope (`@project`) and the API's port. Keep the fork's names
  when you bring a change over.
- A fork made with one of `init-fork.sh`'s carve-out options lacks the
  blocks it removed: in the diff they are lines of the template the fork
  does not have. Leave them out.

## The chassis files

| Path                                                          | Must match                                                                                                                                         | The fork owns                                   |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `package.json` (the root's)                                   | the gate scripts (`check`, `lint`, `knip`, `test`, `audit`, `docs:check`), `overrides`, `engines`, `packageManager` and the toolchain's versions   | its name, the dependencies it adds              |
| `turbo.json`, `packages/db/turbo.json`                        | the task graph: `^build` before `lint` and `typecheck`, `db:generate` before the database's tasks                                                  | the tasks it adds                               |
| `knip.json`                                                   | the entry and project patterns of the template's workspaces                                                                                        | the workspaces it adds                          |
| `.oxlintrc.json`                                              | the `@fitzzero/quickdraw-lint` base, the type-aware rules and their options, the template's overrides                                              | the overrides it adds                           |
| `tsconfig.json` and each workspace's                          | the strict compiler options                                                                                                                        | the paths it adds                               |
| `apps/api/Dockerfile`, `apps/web/Dockerfile`, `.dockerignore` | the stages, the pinned `bun` and `turbo`, the `node` user and the health check                                                                     | none                                            |
| `.husky/`, `scripts/audit.sh`, `scripts/load-env.sh`          | the hooks, the dependency audit and the env layering                                                                                               | the advisories it ignores, each with its reason |
| `apps/api/src/quickdraw.ts`                                   | the one `initQuickdraw`, `AppPrincipal`, `userPrincipal` and the kinds of principal                                                                | the context fields it adds                      |
| `apps/api/src/index.ts`                                       | the order (helmet, CORS from the allowed origins, the 100 kB body limit, the auth routes, then `createServer`) and the refusals to boot            | its own routes and start-up work                |
| `apps/api/src/auth/`                                          | `createAppAuth`, the sessions, the grants loader, the settings (`config.ts`) and the guards on the development sign-in                             | the providers it adds                           |
| `apps/api/src/mcp-server.ts`                                  | the agent's `kind` and the stdio transport                                                                                                         | none                                            |
| `.github/workflows/ci.yml`                                    | every gate: the secret scan, the audit, migration drift, lint, typecheck, the link checks, knip, `docs:check`, the build, the images and the tests | the jobs it adds                                |
| `.claude/`                                                    | the linked rules and skills (`quickdraw-skills link`, `conveyor-skills link`), and `paths:` frontmatter on every rules file                        | its own rules and skills                        |

The fork owns these outright, and a sync never touches them: the services
(`apps/api/src/services/`), the contracts and types (`packages/shared/src/`),
the schema and its migrations, the web app's pages and components,
`docs/api/` (generated by `bun run docs:generate`), `README.md`, the deploy
workflows and `apps/api/env.cloudrun.yaml`.

## After a sync

Run the gates the template's CI runs:

```bash
bun install
bun run check && bun run knip && bun run docs:check && bun run test
```
