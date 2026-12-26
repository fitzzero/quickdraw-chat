#!/usr/bin/env bash
# PreToolUse hook: blocks direct PR creation commands that should use Conveyor MCP
# Forces use of create_pull_request tool instead of gh CLI or git commands for PR creation
#
# Runs on macOS too: POSIX patterns only (grep -E, no Perl ones). Claude Code
# reads the reason for a refusal (exit 2) from stderr.

set -euo pipefail

INPUT=$(cat)
COMMAND=$(printf '%s\n' "$INPUT" | jq -r '.tool_input.command // empty')

if [ -z "$COMMAND" ]; then
  exit 0
fi

# Only enforce the MCP create_pull_request workflow inside a Conveyor *agent*
# context (a task/project runner in a codespace or claudespace), where the PR
# must be linked back to its task. A human maintainer running Claude locally has
# none of these env vars set — let them use gh/git directly; Conveyor still
# auto-syncs a card from the PR via the GitHub webhook.
if [ -z "${CONVEYOR_TASK_ID:-}${CONVEYOR_SESSION_ID:-}${CONVEYOR_TASK_TOKEN:-}${CONVEYOR_PROJECT_TOKEN:-}" ]; then
  exit 0
fi

# One simple command per line: split at an unquoted `;`, `|` or `&&`, and join
# what a quoted newline or a trailing backslash continues. A flag then counts
# only for its own command (`curl … | cut -d,` is a read), and a JSON body
# over several lines stays with its curl.
COMMANDS=$(printf '%s\n' "$COMMAND" | awk -v sq="'" '
  {
    out = ""; continued = 0; n = length($0)
    for (i = 1; i <= n; i++) {
      c = substr($0, i, 1)
      if (c == "\\" && quote != sq) {
        if (i == n) { continued = 1; break }
        i++
        out = out c substr($0, i, 1)
        continue
      }
      if (quote != "") { if (c == quote) quote = "" }
      else if (c == sq || c == "\"") quote = c
      else if (c == "#" && (i == 1 || substr($0, i - 1, 1) ~ /[ \t]/)) break
      else if (c == ";" || c == "|" || (c == "&" && substr($0, i + 1, 1) == "&")) c = "\n"
      out = out c
    }
    printf "%s%s", out, (quote != "" || continued) ? " " : "\n"
  }')

# Match various forms of direct PR creation commands
S='[[:space:]]+'
CREATE="gh${S}pr${S}create|git${S}request-pull|hub${S}pull-request|glab${S}mr${S}create"
if MATCHED=$(printf '%s\n' "$COMMANDS" | grep -oE "(^|[^[:alnum:]_])($CREATE)"); then
  MATCHED=$(printf '%s\n' "$MATCHED" | sed -e 's/^[^[:alnum:]_]//' -e 1q)
  {
    echo "BLOCKED: Use the create_pull_request tool instead of '$MATCHED'."
    echo "Direct PR creation bypasses Conveyor's task management workflow."
    echo "Use: create_pull_request tool with title and body parameters."
  } >&2
  exit 2
fi

# Block curl/wget writes to the GitHub PR API; a plain read passes. A write
# names its method, or sends a body (which makes the request a POST).
PULLS=$(printf '%s\n' "$COMMANDS" |
  grep -E '(curl|wget)[[:space:]].*api\.github\.com/repos/[^/]+/[^/]+/pulls' || true)
METHOD="[[:space:]](-[a-z#]*X|--request|--method)[[:space:]=]*[\"']?(POST|PUT|PATCH|DELETE)([^[:alnum:]_]|\$)"
# -d and -F also at the end of a bundle of curl's flags that take no value (-sSd)
BODY='[[:space:]](-[fgikLNOsSv#]*[dF]|--(data|form|json|post-data|post-file|body-data|body-file))'
if printf '%s\n' "$PULLS" | grep -qiE -e "$METHOD" ||
  printf '%s\n' "$PULLS" | grep -qE -e "$BODY"; then
  {
    echo "BLOCKED: Use the create_pull_request tool instead of direct GitHub API calls."
    echo "Creating PRs via curl/wget bypasses Conveyor's task management workflow."
    echo "Use: create_pull_request tool with title and body parameters."
  } >&2
  exit 2
fi

exit 0
