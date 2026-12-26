# Connecting a fork to Conveyor

This is the end-to-end journey: a cloned fork on one side, Conveyor agents
opening pull requests on the other. Each step names the exact file, command or
setting.

[docs/conveyor-prebake.md](conveyor-prebake.md) is the deep dive on image
baking. This guide links to it rather than repeating it.

## 1. Create the project and connect the repo

1. Create a project in [Conveyor](https://conveyor.rallycryapp.com).
2. Connect your GitHub repository to it. Conveyor matches work to the repo by
   owner and name, so connect the fork, not the template.
3. If the fork still carries the template's names, run the rename first:

   ```bash
   ./scripts/init-fork.sh <your-project-name>
   git add -A && git commit -m 'chore: initialize from template' && git push
   ```

   <!-- ── quickdraw-game:start ── -->

   Add `--without-game` to strip the game foundation at the same time.

   <!-- ── quickdraw-game:end ── -->

## 2. Choose where agents run

Conveyor runs agents on compute you choose in **Project settings → Compute**.
This repo ships support for two shapes:

| Shape                                   | What this repo provides                                    | Best for                                          |
| --------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------- |
| GitHub Codespaces + GitHub Actions bake | `.devcontainer/conveyor/` and a generated bake workflow    | No cloud account. Everything stays inside GitHub. |
| Kubernetes pods (claudespaces)          | `scripts/bake-setup.sh` and `scripts/claudespace-start.sh` | Your own cluster, whether hosted or a local K3s.  |

The two are not exclusive: the same Setup and Start commands feed both, and
the bake producer is a separate setting.

Pick the bake producer in the same panel. **GitHub Actions** needs nothing
beyond the repo; **GCP Cloud Build** needs a linked GCP project.
[docs/conveyor-prebake.md](conveyor-prebake.md) covers the tradeoff and the
self-hosted runner setup.

## 3. Set the two Compute commands

These are the canonical values for this repo. Transcribe them into **Project
settings → Compute**:

- **Setup Command**: `bash scripts/bake-setup.sh`
- **Start Command**: `bash scripts/claudespace-start.sh`

The split matters. Setup runs at image-bake time: it runs `bun install`
(installing bun first where the base image has none) and generates the Prisma
client. Start runs at pod boot, on the card's branch: it reinstalls, brings up
the database, migrates and seeds, then backgrounds `bun run dev`.

A pod boots on the checkout its image baked, moved to the card's branch, and
runs none of the devcontainer lifecycle hooks: whatever the branch changed
since the bake, the database and the dev stack are left to the Start command.
That is why both commands exist.

## 4. Skills: nothing to configure

`@rallycry/conveyor-skills` is a devDependency, and the root `prepare` script
(`husky && conveyor-skills link && quickdraw-skills link`) symlinks its
`conveyor-*` skills into `.claude/skills/` on every install (and quickdraw's
rules and skills into `.claude/`). Dependabot updates the package with the
others, once a month (step 8).

The links are committed and point into `node_modules`, so on a fresh clone
they dangle until the first install. `scripts/claudespace-start.sh` runs a
plain `bun install` at every pod boot, which runs `prepare` again, and CI
checks the links (`conveyor-skills link --check`, and
`quickdraw-skills link --check --strict`). Nothing for you to set up.

## 5. Connect the Conveyor MCP to a local Claude session

An agent Conveyor provisions gets its MCP tools automatically. A Claude
session on your own machine does not.

This repo's `.mcp.json` declares only the project's own `quickdraw-chat` MCP
server (the socket services exposed as tools). There is no `conveyor` entry,
because the connection carries your personal token.

**Preferred path.** In Conveyor, open your project, then **Settings → User
Settings** (`/projects/<project>/user-settings`). The **Connect Claude Code**
section generates the exact command for your account and project. Use that.

**Manual repair**, if the generated command is unavailable or a token expired:

```bash
claude mcp remove conveyor -s local 2>/dev/null;
claude mcp add conveyor -s local \
  -e CONVEYOR_API_URL=<api-url> \
  -e CONVEYOR_USER_TOKEN=<user-token> \
  -e CONVEYOR_PROJECT_ID=<project-id> \
  -- npx -y @rallycry/conveyor-mcp@latest
```

Run it from the repo folder; `-s local` scopes the server there. The `remove`
prefix makes token rotation idempotent. `CONVEYOR_API_URL` and
`CONVEYOR_USER_TOKEN` are required; `CONVEYOR_PROJECT_ID` sets the default
project. Then reload MCP servers and check
`mcp__conveyor__get_connection_context`.

Two failure modes look alike and are not:

- Authentication errors mean the token expired. Re-run the connect flow.
- "Insufficient permissions" is what a mistyped `projectId` produces. Check
  the ID character by character before asking about your role.

## 6. Prebake: what the prebake doc does not cover

Read [docs/conveyor-prebake.md](conveyor-prebake.md) first. These facts
matter to a fork and live nowhere else.

### Image paths carry the template's owner and name

Three checked-in files hardcode `fitzzero/quickdraw-chat` in image paths:

- `.github/workflows/conveyor-prebake.yml`:
  `localhost/fitzzero/quickdraw-chat/conveyor/*` (a local bake's), beside the
  repo it names to the build and the import
- `.devcontainer/conveyor/docker-compose.yml`:
  `ghcr.io/fitzzero/quickdraw-chat/conveyor/*`
- `docs/examples/conveyor-prebake.yml`:
  `ghcr.io/fitzzero/quickdraw-chat/conveyor/*`

The first two carry a "Generated by Conveyor — do not edit" header and say
Conveyor regenerates them. So a fork should get its own paths written for it
on the first bake, not fix them by hand.

What that header states is all this repo can show. If your first bake still
names the template's owner and repo instead of yours, that is a Conveyor-side
problem to raise, not something to patch locally — a hand edit is overwritten
by the next regeneration.

`docs/examples/conveyor-prebake.yml` is documentation, not a live workflow. It
is never regenerated and its paths stay as written.

### The bake secrets are optional and specific to this repo

`.github/workflows/conveyor-prebake.yml` passes four secrets into the build:
`NPM_CACHE_READER_KEY`, `TIPTAP_PRO_TOKEN`,
`FONTAWESOME_NPM_TOKEN` (falling back to `FONT_AWESOME_TOKEN`), and
`GRIMOIRE_BUMP_TOKEN` (falling back to `github.token`).

None of them are needed to bake this repo. They come from the workflow
template, not from this project's dependencies. If you set none of them, the
build receives empty strings (and the workflow's own token in place of
`GRIMOIRE_BUMP_TOKEN`) and succeeds. Do not go looking for values.

### Which devcontainer flavor am I on?

Look at `.devcontainer/conveyor/devcontainer.json`:

- **Prebaked (compose) flavor** — it names `dockerComposeFile`, and
  `docker-compose.yml` pulls `ghcr.io/<owner>/<repo>/conveyor/agent:current`.
  Codespaces boot from the baked image.
- **v1 (features) flavor** — it names `features` (bun and PostgreSQL) and no
  `dockerComposeFile`; the container installs its toolchain at boot (its
  `postStartCommand` installs the Claude Code CLI and the conveyor agent).
  This repo is on this flavor today: the `docker-compose.yml` beside it is not
  referenced.

Conveyor moves `devcontainer.json` between the flavors itself. v1 works with
or without a bake, so enabling the bake is safe at any point.

**Conveyor writes `devcontainer.json` and `docker-compose.yml`** (its "chore:
update conveyor agent runner config" commits). Local edits to them survive
only until its next one. Anything you need permanently belongs in a file
Conveyor does not own. `start.sh` is this repo's: the generated
`postStartCommand` runs it on every container start, and it runs
`scripts/ensure-dev-db.sh`.

## 7. The branch contract

- Agents work on branches named `conveyor/<card-slug>`.
- Pull requests target **`dev`**, the integration branch. CI runs on every
  push and pull request against it.
- **`main`** is the deploy branch. Merging into it deploys to production
  through `.github/workflows/deploy.yml`. Nothing deploys from `dev`.

See [CONTRIBUTING.md](../CONTRIBUTING.md) for the human-facing version.

## 8. Let the upgrades come in

Two files bring new versions as pull requests into `dev`, once they are on the
default branch (`main`, so after the fork's first release):

- `.github/workflows/quickdraw-upgrade.yml`: quickdraw's packages, every day.
  A patch release merges by itself once its CI is green, on a later run.
- `.github/dependabot.yml`: all other packages, once a month.

1. On GitHub, open **Settings → Actions → General → Workflow permissions** and
   turn on **Allow GitHub Actions to create and approve pull requests**. It is
   off by default, and it holds for every workflow in the repository. Without
   it the quickdraw upgrade can't open a pull request.
2. In **Settings → General**, leave **Allow squash merging** on: the patches
   merge that way.
3. After the release, start **Quickdraw upgrade** once in the Actions tab.

Conveyor makes a card with the tag `external-pr` out of each of these pull
requests. It doesn't review them, because their author is a bot, so they wait
for a person: leave **Fallback reviewer account** (**Project settings → Code
Review**) empty to keep it that way. With such an account and **Auto-merge on
AI approval** on, Conveyor also merges what its review approves, a minor
version or Dependabot's updates too. Quickdraw's patches need neither: the
workflow merges those itself.

Merge a quickdraw pull request that waits for a person on GitHub. GitHub holds
back its second CI run until somebody presses **Approve workflows to run**, and
Conveyor's merge refuses the pull request as long as it does.

The linked skill `quickdraw-upgrade` says how to finish an upgrade that has
something left to do by hand.

## 9. Set up the tag glossary

Conveyor tags are the project's glossary: a tag carries a description, an
overview, and the repo paths that belong to the term. Tagging a card hands an
agent that context automatically.

[docs/conveyor-tags.md](conveyor-tags.md) is this project's tag set, with the
repo file each overview is sourced from. Recreate it in your own project from
its tables. Keep every overview sourced from a repo file rather than pasted
into the tag, so editing the file is what updates the glossary.

## Related docs

- [docs/conveyor-prebake.md](conveyor-prebake.md) — image baking in depth
- [docs/conveyor-tags.md](conveyor-tags.md) — the tag glossary and its paths
- [CONTRIBUTING.md](../CONTRIBUTING.md) — branch contract and pre-push gates
- [CLAUDE.md](../CLAUDE.md) — project context for Claude sessions
- [DEPLOYMENT.md](../DEPLOYMENT.md) — production deploys
