#!/usr/bin/env bash
set -euo pipefail

# One-shot template initializer. Run once in a new app, right after cloning the
# template or after GitHub's "Use this template":
#
#   ./scripts/init-fork.sh <app-name> [backend-port] [--scope @yourscope] [--without-game] [--without-storybook] [--standard-only]
#   ./scripts/init-fork.sh acme-books 4010
#   ./scripts/init-fork.sh acme-books --without-game   # non-game fork
#
# Rewrites the app identity (database names, titles, deploy service name,
# devcontainer, MCP server name, the repository that `origin` names), optionally
# the backend port and the @project/* package scope, leaves out what is only the
# template's own, refreshes the lockfile, formats, then deletes itself.
# --without-game removes the entire game foundation first (the game client,
# GameService, DefinitionService, Discord Activity — see scripts/strip-game.mjs).
# --without-storybook removes the component catalog (see
# scripts/strip-storybook.mjs). A new app has two web apps at the same addresses:
# the one that quickdraw-ui draws (apps/web-experimental), which everybody gets,
# and the standard one, one press away. --standard-only removes the first one, and
# its boards: see scripts/strip-experimental.mjs. Framework references
# (quickdraw-core, QuickdrawProvider, ...) are untouched.
#
# scripts/try-fork.sh makes new apps with it and checks them, in CI too.

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Portable in-place sed (GNU: -i, BSD/macOS: -i '')
if sed --version >/dev/null 2>&1; then
  SED_I=(sed -i)
else
  SED_I=(sed -i '')
fi

usage() {
  sed -n '4,/^$/p' "$0"
  exit 1
}

ARGUMENTS="$*"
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
display() {
  echo "$1" | awk -F- '{ for (i = 1; i <= NF; i++) $i = toupper(substr($i, 1, 1)) substr($i, 2) } 1' OFS=" "
}
DISPLAY="$(display "$NAME")"

# The template's name and its repository, from the two files that say them
TEMPLATE="$(node -p 'require("./package.json").name')"
TEMPLATE_URL="$(sed -n 's|^git remote add template \(https://github\.com/.*\)\.git$|\1|p' docs/template-chassis.md)"
TEMPLATE_REPO="${TEMPLATE_URL#https://github.com/}"
# What it was called before. Its dev database, its deploy and the two files of
# Conveyor's can still have that name. And GitHub leads its old address to the
# new one, so a clone of it can name either
BEFORE="quickdraw-chat"
REPO_BEFORE="${TEMPLATE_REPO%/*}/$BEFORE"

# The new app's own repository, if git knows it already: a clone of the
# template itself still names the template's. No password in it is kept.
ORIGIN="$(git remote get-url origin 2>/dev/null || true)"
REPO="$(echo "$ORIGIN" | sed -nE 's#^(https://|ssh://)?([^@/]*@)?github\.com[:/]([^/]+/[^/]+)/?$#\3#p')"
REPO="${REPO%.git}"
HAS_REPO="1"
if [ -z "$REPO" ] || [ "$REPO" = "$TEMPLATE_REPO" ] || [ "$REPO" = "$REPO_BEFORE" ]; then
  HAS_REPO=""
  REPO="your-name/$NAME"
fi

echo "App name:     $NAME"
echo "Display name: $DISPLAY"
echo "Database:     $DB_NAME (+ ${DB_NAME}_test, ${DB_NAME}_shadow)"
if [ -n "$HAS_REPO" ]; then
  echo "Repository:   $REPO"
else
  echo "Repository:   not known yet ('origin' names none of your own on GitHub)"
fi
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

# ── 0. What is only the template's own ───────────────────────────────
# What tries new apps, and the paragraphs and lines between these markers.
rm -f scripts/try-fork.sh scripts/left-behind.mjs .github/workflows/new-app.yml
{ git grep -l "── quickdraw-template:start ──" -- ':!scripts/init-fork.sh' || true; } | while read -r f; do
  awk '/── quickdraw-template:start ──/ { skip = 1 }
    !skip { print }
    /── quickdraw-template:end ──/ { skip = 0 }' "$f" >"$f.tmp"
  cat "$f.tmp" >"$f" # keeps the file's mode
  rm "$f.tmp"
done
# Conveyor wrote these for the template's repository, and writes them anew for
# one that is connected to it. So they stay if they name another one already.
for f in .github/workflows/conveyor-prebake.yml .devcontainer/conveyor/docker-compose.yml; do
  if [ -f "$f" ] && grep -qE "$TEMPLATE_REPO|$REPO_BEFORE" "$f"; then rm "$f"; fi
done
# Its home page says how to make an app of it. This one is made already.
node -e '
  const fs = require("node:fs");
  const [file, name] = process.argv.slice(1);
  const words = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const key of ["featForkTitle", "featForkDesc", "featForkDetail", "quickStartForkHint"]) {
    delete words.Landing[key];
  }
  fs.writeFileSync(file, `${JSON.stringify(words, null, 2)}\n`);
' apps/web/src/messages/en.json

# ── 0b. Optional carve-outs (game first: its wholesale folder deletions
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
# The app's own repository can have the template's name in it, as a fork on
# GitHub does: its address is out of the way until the names are changed
echo "$FILES" | xargs "${SED_I[@]}" -E \
  -e "s|${TEMPLATE_REPO}|@@REPOSITORY@@|g" \
  -e "s|${REPO}|@@REPOSITORY@@|g" \
  -e "s/${TEMPLATE//-/_}|${BEFORE//-/_}/${DB_NAME}/g" \
  -e "s/${TEMPLATE}|${BEFORE}/${NAME}/g" \
  -e "s/$(display "$TEMPLATE")/${DISPLAY}/g" \
  -e "s|@@REPOSITORY@@|${REPO}|g"

# ── 1b. Display brand ─────────────────────────────────────────────────
# The web app brands itself "Quickdraw" front-facing (landing, metadata,
# manifest, README). Rename the word in the files that carry display
# strings: only where no letter touches it, so framework identifiers
# (QuickdrawProvider, useQuickdraw, renderWithQuickdraw, quickdraw-core)
# never match. The middle pattern runs twice, since one match takes the
# character the next would start with ("Quickdraw/Quickdraw").
# The new name can have that word in it, too ("Quickdraw Notes"), so
# @@BRAND@@ stands in its place until all are renamed.
BRAND_FILES="apps/web/src/messages/en.json apps/web/src/lib/site.ts apps/web/public/site.webmanifest README.md"
for f in $BRAND_FILES; do
  [ -f "$f" ] || continue
  "${SED_I[@]}" \
    -e "s/${DISPLAY}/@@BRAND@@/g" \
    -e "s/^Quickdraw\([^A-Za-z]\)/@@BRAND@@\1/" \
    -e "s/\([^A-Za-z]\)Quickdraw\([^A-Za-z]\)/\1@@BRAND@@\2/g" \
    -e "s/\([^A-Za-z]\)Quickdraw\([^A-Za-z]\)/\1@@BRAND@@\2/g" \
    -e "s/\([^A-Za-z]\)Quickdraw\$/\1@@BRAND@@/" \
    -e "s/^Quickdraw\$/@@BRAND@@/" \
    -e "s/@@BRAND@@/${DISPLAY}/g" \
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

# ── 1d. quickdraw's workflows ────────────────────────────────────────
# The template tries their next version (@dev). An app takes the released one.
"${SED_I[@]}" -E \
  "s#(fitzzero/quickdraw/\.github/workflows/app-(ci|advisories)\.yml)@dev#\1@main#" \
  .github/workflows/ci.yml .github/workflows/advisories.yml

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
    -e "s/ports \[4000/ports [${PORT}/g" \
    -e "s/0\.0\.0\.0:4000/0.0.0.0:${PORT}/g" \
    -e "s/API \(:*\)4000/API \1${PORT}/g"

  # `?? 4000` fallbacks only where they mean the backend port — a blanket
  # pass would also hit unrelated numeric defaults (e.g. toast durations)
  "${SED_I[@]}" -e "s/?? 4000/?? ${PORT}/g" -e "s/\([?|][?|]\) \"4000\"/\1 \"${PORT}\"/g" \
    apps/api/src/index.ts \
    apps/api/src/auth/config.ts \
    apps/api/src/auth/index.ts \
    apps/web/src/lib/preview.ts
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

# ── 4. Where the app comes from ──────────────────────────────────────
# The README says it in the place of how to make one, and the app begins a
# changelog of its own: the template's is about the template.
MADE_FROM="[$TEMPLATE]($TEMPLATE_URL) with \`init-fork.sh $ARGUMENTS\`"
if grep -q "^## Using as Template" README.md; then
  awk -v made_from="$MADE_FROM" '
    /^## Using as Template/ { skip = 1; print "## Template"; print "";
      print "This app was made from " made_from "."; print "";
      print "To keep its chassis aligned with the template, see [docs/template-chassis.md](docs/template-chassis.md)."; print "";
      print "Upgrades come by themselves as pull requests into `dev`: [docs/upgrades.md](docs/upgrades.md) has the setup, and says whose code runs there."; print ""; next }
    skip && /^## / { skip = 0 }
    !skip { print }
  ' README.md > README.md.tmp && mv README.md.tmp README.md
fi
cat >CHANGELOG.md <<CHANGELOG
# Changelog

## A new app ($(date +%Y-%m-%d))

Made from $MADE_FROM.

What has changed in the template since that day is in its own changelog.
[docs/template-chassis.md](docs/template-chassis.md) says how to read it, and how to bring a change over.
CHANGELOG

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
  # One lane after the other. All at once is quicker, but on a small computer
  # some test then takes too long, and a sound app would count as broken
  bun run test --concurrency=1
fi

echo ""
echo "✅ Initialized '$NAME'. Next steps:"
if [ -n "$HAS_REPO" ]; then
  echo "   1. git add -A && git commit -m 'chore: initialize from template' && git push"
else
  echo "   1. Make a repository of your own on GitHub, and point this clone at it:"
  echo "        git remote set-url origin <your-repository>"
  echo "      Its address goes in the place of $REPO in these files:"
  git grep -l "$REPO" | sed 's/^/        /'
  echo "      Then: git add -A && git commit -m 'chore: initialize from template' && git push"
fi
echo "   2. git push origin HEAD:dev    # pull requests and upgrades go there. Also if dev exists:"
echo "                                  # it still has the template's names (refused? docs/upgrades.md)"
echo "   3. On GitHub, Settings > Actions > General > Workflow permissions, turn on"
echo "      'Allow GitHub Actions to create and approve pull requests': quickdraw's own"
echo "      workflow opens its upgrades with it, each day (docs/upgrades.md)"
echo "   4. Start it, as README.md says under 'Quick Start' (database: $DB_NAME)"
echo "   5. What the app says of itself is in apps/web/src/lib/site.ts and in apps/web/src/messages/en.json"
echo "      ('Landing'), and its logo, its icons and the picture below a shared link"
echo "      (shared-link.png) are in apps/web/public"
[ -z "$STANDARD_ONLY" ] && echo "      The home page has a tree above the app's name. For your logo there, change one line in" &&
  echo "      apps/web-experimental/src/pages/home-sketches.ts"
[ -z "$WITHOUT_GAME" ] && echo "   6. Another engine than PixiJS for the game? See docs/game-renderer.md"
echo ""
echo "   A merge into main deploys nothing until you say where to: DEPLOYMENT.md has the ways."
echo "   Generated by Conveyor? After steps 1 to 3 the board takes it from here."
echo ""

# Self-delete (this script is one-shot by design)
rm -- "$0"
