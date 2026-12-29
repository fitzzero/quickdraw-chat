#!/usr/bin/env bash
set -euo pipefail

# One-shot template initializer. Run once after forking/cloning quickdraw-chat:
#
#   ./scripts/init-fork.sh <app-name> [backend-port] [--scope @yourscope] [--without-game] [--without-storybook] [--standard-only]
#   ./scripts/init-fork.sh acme-books 4010
#   ./scripts/init-fork.sh acme-books --without-game   # non-game fork
#
# Rewrites the app identity (database names, titles, deploy service name,
# devcontainer, MCP server name), optionally the backend port and the
# @project/* package scope, refreshes the lockfile, formats, then deletes
# itself. --without-game removes the entire game foundation first (the game client,
# GameService, DefinitionService, Discord Activity — see scripts/strip-game.mjs).
# --without-storybook removes the component catalog (see
# scripts/strip-storybook.mjs). A new app has two web apps at the same addresses:
# the one that quickdraw-ui draws (apps/web-experimental), which everybody gets,
# and the standard one, one press away. --standard-only removes the first one, and
# its boards: see scripts/strip-experimental.mjs. Framework references
# (quickdraw-core, QuickdrawProvider, ...) are untouched.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Portable in-place sed (GNU: -i, BSD/macOS: -i '')
if sed --version >/dev/null 2>&1; then
  SED_I=(sed -i)
else
  SED_I=(sed -i '')
fi

usage() {
  sed -n '4,12p' "$0"
  exit 1
}

NAME="${1:-}"
[ -z "$NAME" ] && usage
shift

PORT=""
SCOPE=""
WITHOUT_GAME=""
WITHOUT_STORYBOOK=""
STANDARD_ONLY=""
while [ $# -gt 0 ]; do
  case "$1" in
    --scope)
      SCOPE="${2#@}"
      shift 2
      ;;
    --without-game)
      WITHOUT_GAME="1"
      shift
      ;;
    --without-storybook)
      WITHOUT_STORYBOOK="1"
      shift
      ;;
    --standard-only)
      STANDARD_ONLY="1"
      shift
      ;;
    --with-experimental)
      echo "note: --with-experimental is no longer needed. A new app has both web apps."
      shift
      ;;
    *)
      PORT="$1"
      shift
      ;;
  esac
done

if ! echo "$NAME" | grep -qE '^[a-z][a-z0-9-]*$'; then
  echo "error: app name must be kebab-case (got '$NAME')" >&2
  exit 1
fi
if [ -n "$PORT" ] && ! echo "$PORT" | grep -qE '^[0-9]{4,5}$'; then
  echo "error: backend port must be numeric (got '$PORT')" >&2
  exit 1
fi

DB_NAME="${NAME//-/_}"
# kebab-case -> Title Case ("acme-books" -> "Acme Books") — portable (no GNU \u)
DISPLAY="$(echo "$NAME" | awk -F- '{ for (i = 1; i <= NF; i++) $i = toupper(substr($i, 1, 1)) substr($i, 2) } 1' OFS=" ")"

echo "App name:     $NAME"
echo "Display name: $DISPLAY"
echo "Database:     $DB_NAME (+ ${DB_NAME}_test, ${DB_NAME}_shadow)"
[ -n "$PORT" ] && echo "Backend port: 4000 -> $PORT"
[ -n "$SCOPE" ] && echo "Pkg scope:    @project -> @$SCOPE"
[ -n "$WITHOUT_GAME" ] && echo "Game:         removing (the game client, GameService, definitions, Discord Activity)"
[ -n "$WITHOUT_STORYBOOK" ] && echo "Storybook:    removing (config, stories, docs, CI step)"
if [ -n "$STANDARD_ONLY" ]; then
  echo "Web apps:     the standard one (removing the one that quickdraw-ui draws, and its boards)"
else
  echo "Web apps:     the one that quickdraw-ui draws, and the standard one, one press away"
fi
echo ""

# ── 0. Optional carve-outs (game first: its wholesale folder deletions
# also remove those folders' co-located stories) ──────────────────────
if [ -n "$WITHOUT_GAME" ]; then
  node scripts/strip-game.mjs
fi
if [ -n "$WITHOUT_STORYBOOK" ]; then
  node scripts/strip-storybook.mjs
fi
if [ -n "$STANDARD_ONLY" ]; then
  node scripts/strip-experimental.mjs
fi

# Tracked text files only — never touch node_modules/.git or binaries
# (BSD sed chokes on non-UTF8 bytes). Migration SQL is name-free; the
# lockfile only carries the workspace name (identity pass).
# docs/template-chassis.md names the template itself (its repository, its
# names), which the fork compares itself with: it keeps them.
FILES=$(git ls-files | grep -vE '^packages/db/prisma/migrations/|^docs/template-chassis\.md$|\.(wasm|pck|png|ico|jpg|jpeg|gif|webp|woff2?)$')
# Regular files only: after a carve-out ls-files still lists the deleted
# paths, and the skill and rule links (.claude/) are symlinks that sed would
# fail on (dangling) or replace with copies (installed)
FILES=$(echo "$FILES" | while read -r f; do if [ -f "$f" ] && [ ! -L "$f" ]; then echo "$f"; fi; done)

# ── 1. App identity ──────────────────────────────────────────────────
echo "$FILES" | xargs "${SED_I[@]}" \
  -e "s/quickdraw_chat/${DB_NAME}/g" \
  -e "s/quickdraw-chat/${NAME}/g" \
  -e "s/Quickdraw Chat/${DISPLAY}/g"

# ── 1b. Display brand ─────────────────────────────────────────────────
# The web app brands itself "Quickdraw" front-facing (landing, metadata,
# manifest, README). Rename the word in the files that carry display
# strings: only where no letter touches it, so framework identifiers
# (QuickdrawProvider, useQuickdraw, renderWithQuickdraw, quickdraw-core)
# never match. The middle pattern runs twice, since one match takes the
# character the next would start with ("Quickdraw/Quickdraw").
BRAND_FILES="apps/web/src/messages/en.json apps/web/src/lib/site.ts apps/web/public/site.webmanifest README.md"
for f in $BRAND_FILES; do
  [ -f "$f" ] || continue
  "${SED_I[@]}" \
    -e "s/^Quickdraw\([^A-Za-z]\)/${DISPLAY}\1/" \
    -e "s/\([^A-Za-z]\)Quickdraw\([^A-Za-z]\)/\1${DISPLAY}\2/g" \
    -e "s/\([^A-Za-z]\)Quickdraw\([^A-Za-z]\)/\1${DISPLAY}\2/g" \
    -e "s/\([^A-Za-z]\)Quickdraw\$/\1${DISPLAY}/" \
    -e "s/^Quickdraw\$/${DISPLAY}/" \
    -e "s/\"appName\": \"quickdraw\"/\"appName\": \"${NAME}\"/" \
    -e "s/\"title\": \"quickdraw\"/\"title\": \"${NAME}\"/" \
    "$f"
done

# ── 1c. Deploy placeholders ──────────────────────────────────────────
# apps/api/env.cloudrun.yaml ships the template's own deploy: its domains
# and its admin. A fork starts from neutral placeholders instead, so its
# sign-ins never return to the template's site and no address of the
# template's author gets Admin (DEPLOYMENT.md, "Placeholders").
"${SED_I[@]}" \
  -e "s|^CLIENT_URL: .*|CLIENT_URL: https://app.example.com|" \
  -e "s|^API_URL: .*|API_URL: https://api.example.com|" \
  -e "s|^ADMIN_EMAILS: .*|ADMIN_EMAILS: you@example.com|" \
  apps/api/env.cloudrun.yaml

# ── 2. Backend port (targeted patterns — bare '4000' can be a timeout) ─
if [ -n "$PORT" ]; then
  echo "$FILES" | xargs "${SED_I[@]}" \
    -e "s/localhost:4000/localhost:${PORT}/g" \
    -e "s/4000:4000/${PORT}:${PORT}/g" \
    -e "s/BACKEND_PORT=4000/BACKEND_PORT=${PORT}/g" \
    -e "s/BACKEND_PORT:-4000/BACKEND_PORT:-${PORT}/g" \
    -e "s/EXPOSE 4000/EXPOSE ${PORT}/g" \
    -e "s/\[4000,/[${PORT},/g" \
    -e "s/\"4000\":/\"${PORT}\":/g" \
    -e "s/(4000)/(${PORT})/g" \
    -e "s/ports \[4000/ports [${PORT}/g"

  # `?? 4000` fallbacks only where they mean the backend port — a blanket
  # pass would also hit unrelated numeric defaults (e.g. toast durations)
  "${SED_I[@]}" -e "s/?? 4000/?? ${PORT}/g" -e "s/?? \"4000\"/?? \"${PORT}\"/g" \
    apps/api/src/index.ts \
    apps/api/src/auth/config.ts \
    apps/api/src/auth/index.ts
  # the API image's health check and its comment: `|| 4000`, "else 4000"
  "${SED_I[@]}" -e "s/|| 4000/|| ${PORT}/g" -e "s/else 4000/else ${PORT}/g" apps/api/Dockerfile
  # the devcontainer's forwardPorts list, one port a line
  "${SED_I[@]}" "s/^\([[:space:]]*\)4000,\$/\1${PORT},/" .devcontainer/conveyor/devcontainer.json
fi

# ── 3. Package scope (optional) ──────────────────────────────────────
if [ -n "$SCOPE" ]; then
  # Covers package.json names/deps, source imports, AND the turbo
  # --filter=@project/* references in CI/deploy workflows.
  echo "$FILES" | xargs "${SED_I[@]}" "s|@project/|@${SCOPE}/|g"
fi

# ── 4. README: replace the template instructions ─────────────────────
if grep -q "^## Using as Template" README.md; then
  awk -v name="$NAME" '
    /^## Using as Template/ { skip = 1; print "## Template"; print "";
      print "This project was initialized from [quickdraw-chat](https://github.com/fitzzero/quickdraw-chat) via `init-fork.sh " name "`."; print "";
      print "To keep its chassis aligned with the template, see [docs/template-chassis.md](docs/template-chassis.md)."; print "";
      print "Upgrades come by themselves as pull requests into `dev`: [docs/upgrades.md](docs/upgrades.md) has the setup, and says whose code runs there."; print ""; next }
    skip && /^## / { skip = 0 }
    !skip { print }
  ' README.md > README.md.tmp && mv README.md.tmp README.md
fi

# ── 5. Refresh lockfile + formatting ─────────────────────────────────
echo "Installing dependencies (refreshes lockfile)..."
bun install >/dev/null
if [ -n "$WITHOUT_GAME" ] || [ -n "$STANDARD_ONLY" ]; then
  # The API reference indexes every service: generate it for the ones left
  echo "Regenerating the API reference (docs/api)..."
  bun run docs:generate >/dev/null
fi
echo "Formatting..."
bun run format >/dev/null 2>&1 || true

# ── 6. Carve-out sanity: a broken seam must fail HERE, loudly ────────
if [ -n "$WITHOUT_GAME" ] || [ -n "$WITHOUT_STORYBOOK" ] || [ -n "$STANDARD_ONLY" ]; then
  echo "Verifying the carve-out (db:generate + build + check + knip + test)..."
  bun run db:generate >/dev/null
  bun run build >/dev/null
  bun run check
  bun run knip
  bun run test
fi

echo ""
echo "✅ Initialized '$NAME'. Next steps:"
echo "   1. In a clone of the template itself, first point it at a repository of your own:"
echo "        git remote set-url origin <your-repository>"
echo "      Then, in every new app:"
echo "        git add -A && git commit -m 'chore: initialize from template' && git push"
echo "   2. git push origin HEAD:dev    # pull requests and upgrades go there. Also if dev exists:"
echo "                                  # it still has the template's names (refused? docs/upgrades.md)"
echo "   3. On GitHub, Settings > Actions > General > Workflow permissions, turn on"
echo "      'Allow GitHub Actions to create and approve pull requests': quickdraw's own"
echo "      workflow opens its upgrades with it, each day (docs/upgrades.md)"
echo "   4. docker-compose up -d        # postgres (db: $DB_NAME)"
echo "   5. bun run db:generate && bun run db:migrate && bun run db:seed"
echo "   6. bun run dev                 # sign in via 'Continue as demo user'"
echo "   7. Point GITHUB_URL in apps/web/src/lib/site.ts at your repo"
[ -z "$WITHOUT_GAME" ] && echo "   8. Another engine than PixiJS for the game? See docs/game-renderer.md"
echo ""
echo "   Generated by Conveyor? After steps 1 to 3 the board takes it from here."
echo ""

# Self-delete (this script is one-shot by design)
rm -- "$0"
