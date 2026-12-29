# Conveyor Prebake (GitHub Actions, no GCP)

> For the full fork-connection journey — project creation, Compute commands,
> MCP hookup, branch contract — see
> [conveyor-setup.md](conveyor-setup.md). This page covers image baking only.

Conveyor can "prebake" a project's agent image so agents boot with the
toolchain (conveyor-agent + Claude Code CLI) and your dependencies already
installed, instead of npm-installing them on every start. There are two bake
producers; this doc covers the one that needs **no cloud account at all**:

| Producer                  | Needs                   | Where it runs                                |
| ------------------------- | ----------------------- | -------------------------------------------- |
| GCP Cloud Build (default) | A linked GCP project    | Cloud Build                                  |
| **GitHub Actions**        | Nothing beyond the repo | GitHub-hosted or your own self-hosted runner |

The live workflow's last steps say where the images land. With **Bake
Locally** on, as this repo has it, the runner imports them into its own
machine's cluster (`localhost/<owner>/<repo>/conveyor/*:current`), and the
claudespace pods there boot from them. The compose flavor of the generated
devcontainer (`.devcontainer/conveyor/`) boots codespaces from GHCR instead
(`ghcr.io/<owner>/<repo>/conveyor/*:current`). That stacks with GitHub's own
codespace _prebuild_ feature — a prebuild snapshot of a prebaked devcontainer
is the fastest boot.

## What Conveyor generates vs what you configure

**Conveyor generates** (do not hand-edit — regenerated and re-committed
whenever bake configuration drifts):

- `.github/workflows/conveyor-prebake.yml` — the bake workflow. A minimal
  shape illustration lives at [`docs/examples/conveyor-prebake.yml`](examples/conveyor-prebake.yml);
  the live workflow Conveyor commits is much larger and has your repo's
  owner/name baked in. The `run-name` carries a content hash Conveyor uses to
  match the run to its pending build record — renaming the workflow or the
  run-name breaks completion detection.
- `.devcontainer/conveyor/devcontainer.json` and `docker-compose.yml` — the
  devcontainer itself, in whichever flavor matches the bake state.

**You configure** (Conveyor project settings → Compute):

- **Image Bake Runner** → `GitHub Actions`.
- **Actions Runner Label** (optional) — the workflow's `runs-on`. Empty means
  `ubuntu-latest` (GitHub-hosted). Set `self-hosted` to target your own
  runner.
- **Bake Locally** (optional, under Pod Image) — import the images into the
  runner machine's own cluster instead of pushing them, for the claudespace
  pods that cluster runs. It needs a self-hosted runner on that machine.
- **Setup Command** — baked into the image (this repo's:
  `bash scripts/bake-setup.sh`). It runs during the Actions build _without_
  any Conveyor-managed secrets: the live workflow hands it four repo Actions
  secrets by name ([conveyor-setup.md](conveyor-setup.md) lists them), and no
  others.

No registry credentials are needed: a bake that pushes to GHCR does so with
the workflow's own `GITHUB_TOKEN` (`packages: write`), and a local bake pushes
nothing (this repo's workflow asks only `contents: read`).

## Self-hosted runner in ~5 minutes

Any Linux box with Docker and its Compose plugin works (the bake is
`docker build`, a `docker compose` run of the Setup Command, and
`docker commit`):

```bash
# Repo → Settings → Actions → Runners → New self-hosted runner, then:
mkdir ~/actions-runner-<repo> && cd ~/actions-runner-<repo>
curl -o actions-runner.tar.gz -L <download url from the runner page>
tar xzf actions-runner.tar.gz
./config.sh --url https://github.com/<owner>/<repo> --token <registration token>
sudo ./svc.sh install && sudo ./svc.sh start   # systemd service, survives reboots
```

The default labels (`self-hosted`, `Linux`, `X64`) are enough for a runner
label of `self-hosted`. The runner user must be able to run `docker` (member
of the `docker` group). A local bake also imports the images into the
machine's own cluster: the runner needs k3s, nerdctl or ctr there, and root
for the import (the import step's errors name the sudoers grant).

## Flow, end to end

1. You save the settings above; Conveyor commits the workflow + devcontainer.
2. When bake content drifts (setup command, deps, template changes), Conveyor
   dispatches the workflow with a content hash.
3. The run builds the agent image, runs the Setup Command in it beside any
   declared sidecar (e.g. postgres), and commits both as images, which it
   pushes, or imports into the runner's cluster when it bakes locally.
4. Conveyor's webhook sees the run complete and records the images.
5. New pods, and codespaces on the compose flavor, boot from the baked images
   with the dependencies installed: a pod's Start Command catches them up
   with its branch, then readies the database and starts the dev stack.

The v1 (features) devcontainer works with or without a bake (it installs the
toolchain at boot), so enabling this is safe at any point.

## Claudespace pods (Kubernetes provider)

Pods boot differently from codespaces: a pod boots **on the checkout its image
baked** (`/workspaces/repo`; a fresh clone where the image has none), moves it
to the card's branch, and runs **none** of the devcontainer lifecycle hooks.
The bake's `node_modules` and Prisma client may lag the branch, and with them
the `.claude/` skill and rule links (they point into `node_modules`); the
database is not migrated or seeded, and the dev stack is not running.

The two Compute commands split the work:

- **Setup Command** → `bash scripts/bake-setup.sh` — runs at image-bake time:
  `bun install` (installing bun first where the base image has none), Prisma
  generate.
- **Start Command** → `bash scripts/claudespace-start.sh` — runs at pod boot,
  on the card's branch: `bun install` (the root `prepare` script re-links the
  `.claude/` skills and rules), database via `scripts/ensure-dev-db.sh`,
  migrate + seed, best-effort code graph, then backgrounds `bun run dev`
  (API :4000, web :3000).

`scripts/ensure-dev-db.sh` is shared with `.devcontainer/conveyor/start.sh`
and picks its mode from env: an injected `DATABASE_URL` with a non-localhost
host means wait-for-ready only. Otherwise it works on localhost, where a pod's
declared **PostgreSQL sidecar** (the recommended setup) listens: it starts a
server only when none answers there (apt-installing one if needed), then
creates the dev role and databases where it reaches the postgres superuser.
Every step is idempotent and there is no sentinel file — a sentinel written
during a bake run would freeze into the image and skip setup on every boot.

Pods set `CONVEYOR_CONTAINER_ROLE` (and bakes `CONVEYOR_POD_IMAGE_BUILD` /
`CONVEYOR_PREBAKED`); `scripts/load-env.sh` treats these as container contexts
so pods load `.env.infra.codespaces` and bind `0.0.0.0`.

A card's preview opens the app at the pod's own address, such as
`https://3000-<pod>-preview.example.net`. In development the web apps then call
the API at the same name with its own port (`apps/web/src/lib/preview.ts`), and
the API lets in the previews of its own pod only, by `CONVEYOR_WORKSPACE_ID`
(`apps/api/src/auth/config.ts`). Sign in with a demo user there: Google, Discord
and GitHub return to a fixed address, so they don't work through a preview.
