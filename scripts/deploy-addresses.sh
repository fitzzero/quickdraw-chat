#!/usr/bin/env bash
set -euo pipefail

# The two addresses that the web app is built with, out of the API's settings, so
# that each stands in one place:
#
#   scripts/deploy-addresses.sh [apps/api/env.cloudrun.yaml]
#
# It prints them as `NAME=value` lines. Both go into what browsers load, and no
# setting changes them there later. So it stops at one that can't be right: it
# says what to set, and prints nothing.

FILE="${1:-apps/api/env.cloudrun.yaml}"
LINES=""
FAILED=""

fail() {
  echo "::error::$1 in $FILE $2" >&2
  FAILED=1
}

# address <the setting> <its name in the web app> <whose address it is>
address() {
  local value host
  # The first line with that name, as YAML has it: in quotes or not, with a
  # comment behind it or not
  value="$(sed -nE "s/^$1:[[:space:]]+//p" "$FILE")"
  value="${value%%$'\n'*}"
  value="${value%$'\r'}"
  if [[ $value =~ ^\"([^\"]*)\" ]] || [[ $value =~ ^\'([^\']*)\' ]]; then
    value="${BASH_REMATCH[1]}"
  else
    value="${value%%[[:space:]]#*}"
  fi
  value="${value%"${value##*[![:space:]]}"}"
  value="${value%/}"

  if [ -z "$value" ]; then
    fail "$1" "is missing. Set it to $3, such as https://$4"
    return
  fi
  host="${value#*://}"
  host="${host%%[:/]*}"
  case "$host" in
    example.com | *.example.com | localhost | *.localhost | 127.* | 0.0.0.0)
      fail "$1" "is $value, where nobody finds this app. Set it to $3, such as https://$4"
      return
      ;;
  esac
  if ! [[ $value =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]]; then
    fail "$1" "is $value. It has to be $3 and nothing else, such as https://$4"
    return
  fi
  LINES="$LINES$2=$value"$'\n'
}

address API_URL NEXT_PUBLIC_API_URL "the API's public address" "api.your-domain.com"
address CLIENT_URL NEXT_PUBLIC_SITE_URL "the web app's public address" "your-domain.com"
[ -z "$FAILED" ] || exit 1
printf '%s' "$LINES"
