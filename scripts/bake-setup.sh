#!/usr/bin/env bash
# Conveyor prebake setup command.
#
# Point the project's bake Setup Command (Conveyor → Settings → Compute) at
# this script rather than pasting shell into the settings field, so what the
# image bakes is versioned, reviewable, and changes with the repo.
#
# Context: Conveyor generates the bake (this repo's is
# .github/workflows/conveyor-prebake.yml). On its own base image (a slim Node
# image with bun and the agent toolchain) it copies the repo to
# /workspaces/repo, runs this script there beside a PostgreSQL sidecar, and
# commits the image claudespace pods boot on. The script also covers a base
# image without the toolchain this repo expects:
#
#   1. Node 24. .nvmrc pins it, CI honours it via `actions/setup-node` with
#      `node-version-file`, and package.json's engines take >=24. Best-effort
#      here: where the base image ships nvm, the bake switches to .nvmrc's
#      version. Conveyor's ships none, and its Node satisfies engines.
#   2. bun, installed only where the base image has none (a bare `bun install`
#      as the Setup Command fails there with "bun: command not found").
#      Conveyor's brings its own, at a version Conveyor pins; CI follows
#      package.json's packageManager.
#
# Deliberately NOT done here: migrations and seeding.
# scripts/claudespace-start.sh runs them at pod boot, once the pod is on its
# branch and scripts/ensure-dev-db.sh has readied the database the dev stack
# uses. `prisma generate` is safe here: it reads schema.prisma and writes the
# client, it never connects.

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo ">> Prebake setup for $(basename "$ROOT")"

# 1. Node from .nvmrc (best-effort: only where the base image ships nvm)
if [ -s "${NVM_DIR:-/usr/local/share/nvm}/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "${NVM_DIR:-/usr/local/share/nvm}/nvm.sh"
  if nvm install && nvm use; then
    echo ">> Node $(node --version) (from .nvmrc)"
  else
    echo ">> WARN: nvm could not install $(cat .nvmrc) — staying on $(node --version)"
  fi
else
  echo ">> WARN: nvm not found — staying on Node $(node --version), .nvmrc wants $(cat .nvmrc)"
fi

# 2. bun
if ! command -v bun &>/dev/null; then
  echo ">> Installing bun..."
  curl -fsSL https://bun.sh/install | bash
fi
export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
export PATH="$BUN_INSTALL/bin:$PATH"
echo ">> bun $(bun --version)"

# 3. Dependencies. --ignore-scripts mirrors CI; the Prisma client is generated
#    explicitly below rather than via a postinstall hook, and the root
#    `prepare` (husky, the .claude/ skill and rule links) waits for the plain
#    install scripts/claudespace-start.sh runs at pod boot.
echo ">> Installing dependencies..."
bun install --frozen-lockfile --ignore-scripts

# 4. Prisma client — the expensive generate step, baked in so pods skip it.
echo ">> Generating Prisma client..."
bun run db:generate

echo ">> Prebake setup complete"
