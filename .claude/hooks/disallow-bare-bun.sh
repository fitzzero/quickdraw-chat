#!/usr/bin/env bash
# PreToolUse hook: blocks bare `bun <script>` commands that should use `bun run <script>`
# These bare commands invoke bun's built-in tools instead of package.json scripts (which route through turbo).

set -euo pipefail

INPUT=$(cat)
COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty')

if [ -z "$COMMAND" ]; then
  exit 0
fi

# The root package.json's script names, read on each call so the list never
# drifts from them: a bare `bun <script>` runs bun's built-in of that name
# where one exists (`bun test`, `bun build`, `bun audit`), not the script
ROOT="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
SCRIPTS=$(jq -r '.scripts // {} | keys | join("|")' "$ROOT/package.json" 2>/dev/null || true)
if [ -z "$SCRIPTS" ]; then
  exit 0
fi

# Match `bun <script>` anywhere in the command, with optional trailing args
# but NOT `bun run <script>`, `bun x <script>`, `bunx`, `bun install`, etc.
if echo "$COMMAND" | grep -qP '(?<!\w)bun\s+(?!run\b|x\b|install\b|add\b|remove\b|update\b|link\b|unlink\b|pm\b|init\b|create\b|upgrade\b|completions\b|repl\b|exec\b|--)('"$SCRIPTS"')(\s|$|;|&|\|)'; then
  MATCHED=$(echo "$COMMAND" | grep -oP '(?<!\w)bun\s+('"$SCRIPTS"')(\s|$|;|&|\|)' | head -1 | sed 's/[;&| ]*$//')
  echo "BLOCKED: Use 'bun run <script>' instead of '$MATCHED'."
  echo "Bare bun commands invoke bun built-ins, not the package.json scripts (which route through turbo)."
  exit 2
fi

exit 0
