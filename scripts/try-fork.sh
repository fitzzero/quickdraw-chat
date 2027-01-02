#!/usr/bin/env bash
set -euo pipefail

# Makes a new app from this template in a folder of its own, as somebody does
# who starts one, and tries whether it works:
#
#   scripts/try-fork.sh <folder> [what init-fork.sh takes]
#
#   scripts/try-fork.sh /tmp/everything
#   scripts/try-fork.sh /tmp/no-game --without-game
#   scripts/try-fork.sh /tmp/books acme-books 4010 --scope @acme
#
# Without a name, the app is called like its folder. That has to be new or
# empty, and outside of this checkout, which is only read: what git knows of
# it, as it is right now, becomes the new app's first commit. A new file counts
# from `git add` on.
#
# .github/workflows/new-app.yml does this for the kinds of app that people make.

HERE="$(cd "$(dirname "$0")/.." && pwd)"

fail() {
  echo "error: $1" >&2
  exit 1
}

if [ $# -eq 0 ]; then
  sed -n '4,/^$/p' "$0"
  exit 1
fi
FOLDER="$(node -p 'require("node:path").resolve(process.argv[1])' "$1")"
shift
case "${1:-}" in
  "" | -*) set -- "$(basename "$FOLDER")" "$@" ;;
esac
case "$FOLDER/" in
  "$HERE"/*) fail "$FOLDER is inside of this checkout" ;;
esac
mkdir -p "$FOLDER"
[ -z "$(ls -A "$FOLDER")" ] || fail "$FOLDER isn't empty"

# Nobody's new app begins with these. And no check may reach a database
unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE
unset DATABASE_URL TEST_DATABASE_URL SHADOW_DATABASE_URL

(
  cd "$HERE"
  git ls-files -z | while IFS= read -r -d '' file; do
    # git goes on listing a file that somebody has deleted
    if [ -e "$file" ] || [ -L "$file" ]; then printf '%s\0' "$file"; fi
  done | tar --null -cf - -T -
) | tar -xf - -C "$FOLDER"
cd "$FOLDER"
git init -q -b main .
git config user.name "try-fork"
git config user.email "try-fork@example.com"
git add -A -f
git commit -q --no-verify -m "The template"

RESULTS=""
FAILED=""
# step <what it is> <command...>: runs it, and keeps how long it took
step() {
  local what="$1" started=$SECONDS outcome="ok" took
  shift
  echo ""
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::group::$what"; else echo "── $what"; fi
  "$@" || outcome="**failed**"
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::endgroup::"; fi
  took=$((SECONDS - started))
  took="$((took / 60)) min $((took % 60)) s"
  echo "── $what: $outcome after $took"
  RESULTS="$RESULTS| $what | $took | $outcome |
"
  [ "$outcome" = "ok" ] || FAILED="1"
}

# What the web server at this address sends, once it answers. Further words are for served.ts
asks_web() {
  local web="$1" name page
  shift
  name="$(node -p 'JSON.parse(require("node:fs").readFileSync("apps/web/public/site.webmanifest", "utf8")).name')"
  for _ in $(seq 1 60); do
    if page="$(curl -fsS "$web/" 2>/dev/null)"; then
      if ! echo "$page" | grep -F "<title>$name" >/dev/null; then
        echo "/ isn't the home page of $name"
        return 1
      fi
      # With both web apps: every page of each, and all scripts that they load
      if [ -f apps/web-experimental/scripts/served.ts ]; then
        bun run --cwd apps/web-experimental served "$web" "http://localhost:$(sed -n 's/^BACKEND_PORT=//p' .env.infra)" "$@"
      fi
      return
    fi
    sleep 1
  done
  echo "The web server didn't answer / within a minute"
  return 1
}
# answers <folder> [words for served.ts]: what its server sends, such as `next start`
answers() {
  local folder="$1" port server result=0
  shift
  port="$(node -e 'const s = require("node:net").createServer().listen(0, () => { console.log(s.address().port); s.close(); })')"
  set -m # a process group of its own, so that all of it ends below
  PORT="$port" bun run --cwd "$folder" start &
  server=$!
  set +m
  asks_web "http://localhost:$port" "$@" || result=1
  kill -- "-$server"
  wait "$server" 2>/dev/null || true
  return "$result"
}

# All that git would take from the folder, as one name for it
contents() {
  GIT_INDEX_FILE="$FOLDER/.git/try-fork" sh -c 'git add -A && git write-tree'
}
# The first commit goes through the hooks that the install has set up. No check
# may have changed a file before it
first_commit() {
  git add -A && git commit -q -m "chore: initialize from template" || return 1
  [ "$(git rev-parse 'HEAD^{tree}')" = "$MADE" ] && return
  echo "The checks have changed files:"
  git diff --stat "$MADE" HEAD
  return 1
}

step "init-fork.sh $*" ./scripts/init-fork.sh "$@"
if [ -z "$FAILED" ]; then
  MADE="$(contents)"
  step "nothing is left behind" node "$HERE/scripts/left-behind.mjs" .
  step "bun install --frozen-lockfile" bun install --frozen-lockfile
  step "bun run check:ci" bun run check:ci
  step "bun run build" bun run build
  step "bun run test:unit" bun run test:unit
  step "the web server answers /" answers apps/web
  step "bun run build:cloudflare" bun run build:cloudflare
  step "Cloudflare's server answers /" answers apps/web-cloudflare
  if [ -f apps/web-experimental/scripts/alone.ts ]; then
    step "bun run build:alone" bun run build:alone
    step "the quickdraw-ui app's own server answers /" answers apps/web-experimental --alone
  fi
  step "the first commit" first_commit
fi

TABLE="| Step | Time | Outcome |
| --- | --- | --- |
$RESULTS"
echo ""
echo "$FOLDER"
echo ""
echo "$TABLE"
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then echo "$TABLE" >>"$GITHUB_STEP_SUMMARY"; fi
[ -z "$FAILED" ]
