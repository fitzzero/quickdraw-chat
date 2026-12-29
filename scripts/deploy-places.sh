#!/usr/bin/env bash
set -euo pipefail

# What a run of .github/workflows/deploy.yml deploys, and where to. The project
# says it with two repository variables, and whoever starts a run by hand can
# leave something out:
#
#   DEPLOY_API, DEPLOY_WEB   the name of the place. Empty: it isn't deployed
#   EVENT                    push, or workflow_dispatch with these three:
#   DB_MIGRATIONS            skip, auto or only
#   CHOSEN_API, CHOSEN_WEB   true or false
#
# It prints `api=`, `web=` and `migrate=` for the jobs, each empty if that one is
# left out. The same in words goes to the run's summary. A name that it doesn't
# know is a mistake: then nothing is printed, and nothing deploys.

# The names that each can have. For one more: its name here, and a job in
# deploy.yml that runs when `needs.places.outputs` has that name.
API_PLACES="cloud-run"
WEB_PLACES="cloud-run cloudflare"

SUMMARY="${GITHUB_STEP_SUMMARY:-/dev/null}"
say() { echo "- $1" >>"$SUMMARY"; }

# check <variable> <its value> <the names it can have>
check() {
  local name
  [ -n "$2" ] || return 0
  for name in $3; do
    if [ "$2" = "$name" ]; then return 0; fi
  done
  say "\`$1\` is \"$2\", and no place has that name. Nothing is deployed."
  echo "::error::The repository variable $1 is \"$2\", and no place has that name. It can be: ${3// /, }" >&2
  return 1
}
known=true
check DEPLOY_API "${DEPLOY_API:-}" "$API_PLACES" || known=false
check DEPLOY_WEB "${DEPLOY_WEB:-}" "$WEB_PLACES" || known=false
[ "$known" = true ] || exit 1

by_hand=false
if [ "${EVENT:-push}" != push ]; then by_hand=true; fi

# place_of <what> <variable> <its value> <chosen> <the names it can have>: where it goes in this run
place_of() {
  if [ -z "$3" ]; then
    say "**$1:** not deployed. The repository variable \`$2\` switches it on, with the name of the place (\`${5// /\`, \`}\`)."
  elif [ "$by_hand" = true ] && { [ "$4" != true ] || [ "${DB_MIGRATIONS:-}" = only ]; }; then
    say "**$1:** left out by hand."
  else
    say "**$1:** goes to \`$3\`."
    echo "$3"
  fi
}
api="$(place_of "API" DEPLOY_API "${DEPLOY_API:-}" "${CHOSEN_API:-}" "$API_PLACES")"
web="$(place_of "Web app" DEPLOY_WEB "${DEPLOY_WEB:-}" "${CHOSEN_WEB:-}" "$WEB_PLACES")"

# The database is the API's. Without a place for that one, no migration runs either
migrate=""
if [ -n "${DEPLOY_API:-}" ]; then
  if [ "$by_hand" = true ] && [ "${DB_MIGRATIONS:-skip}" = skip ]; then
    say "**Migrations:** left out by hand."
  else
    say "**Migrations:** run first."
    migrate=true
  fi
fi

echo "api=$api"
echo "web=$web"
echo "migrate=$migrate"
