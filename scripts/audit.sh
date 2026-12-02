#!/usr/bin/env bash
# The dependency audit (`bun run audit`), blocking in CI: `bun audit` over
# bun.lock, failing on any advisory that is not ignored below.
#
# An advisory is ignored only while no release inside its parent's range
# fixes it and its vector does not reach this app. Each entry names the copy
# it covers and when it comes out. An ignore matches its advisory in every
# copy of the package, so keep the list short and read it again whenever the
# lockfile moves. The `overrides` in the root package.json are the other
# half: they lift a copy that a parent pins narrowly onto a patched release
# (.claude/rules/security.md lists them).

set -euo pipefail

cd "$(dirname "$0")/.."

IGNORES=(
  # esbuild GHSA-g7r4-m6w7-qqqr (low): its development server reads any file
  # on Windows. The only affected copy is tsup's own esbuild 0.27 (tsup 8
  # takes ^0.27), and tsup never starts that server. Out when tsup moves to
  # esbuild 0.28.1 or later.
  --ignore=GHSA-g7r4-m6w7-qqqr
  # ── quickdraw-game:start ──
  # zod GHSA-mrhx-c7xc-m3w5 (high): validating an oversized constrained
  # collection exhausts memory, fixed in zod 4.6.6 and no 3.x release. The
  # app's zod is 4.6.7; the affected copy is @discord/embedded-app-sdk's
  # zod 3, which checks the Discord client's messages inside the Activity's
  # page. Out when the SDK moves to zod 4.
  --ignore=GHSA-mrhx-c7xc-m3w5
  # ── quickdraw-game:end ──
)

exec bun audit "${IGNORES[@]}" "$@"
