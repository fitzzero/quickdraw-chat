#!/usr/bin/env node
/**
 * Remove the web app that quickdraw-ui draws (apps/web-experimental), the
 * switch to it, and what only it shows: the boards, and the page with every
 * input. Then everybody gets the standard app, at the same addresses.
 *
 * Called by `init-fork.sh <name> --standard-only`, or run standalone:
 *
 *   node scripts/strip-experimental.mjs
 *
 * It works as the other strip scripts do: whole paths go, and in shared files
 * what stands between the markers `── quickdraw-experimental:start ──` and
 * `── quickdraw-experimental:end ──` (any comment syntax). JSON files, which
 * hold no comments, lose their keys below. Each of these scripts looks for
 * leftovers of its own part everywhere, so none may name another's part.
 *
 * Self-deletes on success.
 */

import { execSync } from "node:child_process";
import {
  existsSync,
  globSync,
  lstatSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), ".."));
const SELF = "scripts/strip-experimental.mjs";
const START = "── quickdraw-experimental:start ──";
const END = "── quickdraw-experimental:end ──";

// ── 1. Whole paths ──────────────────────────────────────────────────────
for (const path of [
  "apps/web-experimental",
  // what the web app's build makes from it
  "apps/web/public/_ui",
  "apps/web/src/app/%5Fui",
  "apps/web/src/components/layout/ExperimentalSwitch.tsx",
  "apps/web/src/components/layout/ExperimentalSwitch.test.tsx",
  "apps/browser-tests/tests/both-apps.spec.ts",
  "apps/browser-tests/tests/lab.spec.ts",
  "apps/browser-tests/tests/board.spec.ts",
  "apps/browser-tests/tests/board-talk.spec.ts",
  "apps/browser-tests/tests/board-corners.spec.ts",
  "apps/browser-tests/tests/board-full.spec.ts",
  "apps/browser-tests/tests/board-lost.spec.ts",
  "apps/browser-tests/tests/board-try.spec.ts",
  "apps/browser-tests/tests/pages.spec.ts",
  "apps/browser-tests/tests/looks.spec.ts",
  "apps/browser-tests/tests/wave-here.spec.ts",
  "apps/browser-tests/tests/sign-in-here.spec.ts",
  "apps/browser-tests/tests/admin-here.spec.ts",
  "apps/browser-tests/tests/chats-here.spec.ts",
  "apps/browser-tests/tests/chat-here.spec.ts",
  "apps/browser-tests/tests/files-here.spec.ts",
  "apps/browser-tests/tests/first-here.spec.ts",
  "apps/browser-tests/tests/home-here.spec.ts",
  "apps/browser-tests/tests/inputs-here.spec.ts",
  "apps/browser-tests/tests/tree-here.spec.ts",
  "apps/browser-tests/tests/snakes-here.spec.ts",
  "apps/browser-tests/tests/details-here.spec.ts",
  "apps/browser-tests/tests/letters-here.spec.ts",
  "apps/browser-tests/tests/mine-here.spec.ts",
  "apps/browser-tests/tests/develop-here.spec.ts",
  "apps/browser-tests/tests/scripts-here.spec.ts",
  "apps/browser-tests/alone.config.ts",
  "apps/browser-tests/alone-setup.ts",
  "apps/browser-tests/alone-cloudflare.config.ts",
  "apps/web-cloudflare/alone",
  "apps/browser-tests/board-server.ts",
  "apps/browser-tests/board-steps.ts",
  "apps/browser-tests/contrast.ts",
  "apps/browser-tests/develop-steps.ts",
  "apps/browser-tests/first-steps.ts",
  "apps/browser-tests/letters.ts",
  "apps/browser-tests/look-steps.ts",
  "apps/browser-tests/pages-steps.ts",
  ".claude/rules/web-experimental.md",
  // only deploy.yml's look at production asks them
  "apps/web-cloudflare/scripts/trace.ts",
  "apps/web-cloudflare/scripts/trace.test.ts",
  "packages/shared/src/contracts/board.ts",
  "packages/shared/src/board-wire.ts",
  "packages/shared/src/board-talk-wire.ts",
  "packages/shared/src/contracts/inputs.ts",
  "apps/api/src/services/board",
  "apps/api/src/services/inputs",
  "apps/api/src/board-tools.ts",
  "apps/api/src/__tests__/services/board.int.test.ts",
  "apps/api/src/__tests__/services/board-agent.int.test.ts",
  "apps/api/src/__tests__/services/board-wait.int.test.ts",
  "apps/api/src/__tests__/services/board-door.int.test.ts",
  "apps/api/src/__tests__/services/board-rows.int.test.ts",
  "apps/api/src/__tests__/services/board-talk.int.test.ts",
  "apps/api/src/__tests__/services/board-full.int.test.ts",
  "apps/api/src/__tests__/services/board-random.int.test.ts",
  "apps/api/src/__tests__/services/board-shares.int.test.ts",
  "apps/api/src/__tests__/services/board-size.int.test.ts",
  "apps/api/src/__tests__/services/board-space.int.test.ts",
  "apps/api/src/__tests__/services/inputs.int.test.ts",
  "apps/api/src/__tests__/services/__budgets__/board.int.test.ts.json",
  "apps/api/src/__tests__/services/__budgets__/board-door.int.test.ts.json",
  "apps/api/src/__tests__/services/__budgets__/board-space.int.test.ts.json",
  "apps/api/src/__tests__/services/__budgets__/board-talk.int.test.ts.json",
  "apps/api/src/__tests__/services/__budgets__/inputs.int.test.ts.json",
  "apps/api/src/__tests__/utils/board-agent.ts",
  "apps/api/src/__tests__/utils/board-page.ts",
  "apps/api/src/__tests__/utils/board-threads.ts",
  "apps/api/src/__tests__/utils/small-server.ts",
  "apps/api/src/__tests__/utils/table-away.ts",
  "apps/api/src/__tests__/utils/board-turn.ts",
  "apps/api/src/__tests__/utils/line.ts",
  "apps/api/src/__tests__/utils/other-server.ts",
  "docs/api/boardService.md",
  "docs/api/inputsService.md",
  // safe: a fork starts on a fresh database
  ...globSync("packages/db/prisma/migrations/*_{boards,board_keys,board_talk,inputs}"),
]) {
  rmSync(path, { recursive: true, force: true });
  console.log(`  deleted ${path}`);
}

// ── 2. Marked blocks in shared files ────────────────────────────────────
// Regular files only: the skill and rule links (.claude/) are symlinks
const tracked = execSync("git ls-files", { encoding: "utf8" })
  .split("\n")
  .filter((file) => file !== "" && file !== SELF)
  .filter((file) => existsSync(file) && lstatSync(file).isFile());
for (const file of tracked) {
  const content = readFileSync(file, "utf8");
  if (!content.includes(START)) continue;
  let inBlock = false;
  const kept = content.split("\n").filter((line) => {
    if (line.includes(START)) inBlock = true;
    const keep = !inBlock;
    if (line.includes(END)) inBlock = false;
    return keep;
  });
  writeFileSync(file, kept.join("\n"));
  console.log(`  stripped markers in ${file}`);
}

// ── 3. JSON files ───────────────────────────────────────────────────────
function editJson(path, edit) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  edit(data);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`  edited ${path}`);
}

editJson("package.json", (data) => {
  delete data.scripts["dev:alone"];
  delete data.scripts["build:alone"];
  delete data.scripts["test:alone"];
  delete data.scripts["test:alone-cloudflare"];
});
editJson("apps/browser-tests/package.json", (data) => {
  delete data.scripts["test:alone"];
  delete data.scripts["test:alone-cloudflare"];
});
editJson("apps/web/package.json", (data) => {
  data.scripts.build = "next build";
  delete data.devDependencies["@project/web-experimental"];
});
editJson("apps/web-cloudflare/package.json", (data) => {
  delete data.scripts["start:alone"];
  delete data.devDependencies["@project/web-experimental"];
});
for (const path of ["apps/api/package.json", "packages/shared/package.json"]) {
  editJson(path, (data) => {
    delete data.devDependencies["@fitzzero/quickdraw-ui"];
    delete data.exports?.["./board-wire"];
  });
}
// Under CI the snapshot fails for a cell that nobody records any more
editJson("apps/api/src/__tests__/services/__access__/access-snapshot.int.test.ts.json", (data) => {
  /** The cells of what only that app shows, and the caller with a key for boards in all the others. */
  const isGone = (key) => /^(?:board|inputs)Service/.test(key) || key === "boardAgent";
  const drop = (cells) => {
    for (const [key, value] of Object.entries(cells ?? {})) {
      if (isGone(key)) delete cells[key];
      else if (typeof value === "object") drop(value);
    }
  };
  drop(data);
});
editJson("apps/web/src/messages/en.json", (data) => {
  delete data.Common.otherApp;
});
editJson("turbo.json", (data) => {
  for (const name of ["@project/web#build", "@project/web#build:browser"]) {
    const build = data.tasks[name];
    for (const key of ["inputs", "outputs"]) {
      build[key] = build[key].filter((glob) => !glob.includes("public/_ui"));
    }
  }
});
editJson("knip.json", (data) => {
  delete data.workspaces["apps/web-experimental"];
  const cloudflare = data.workspaces["apps/web-cloudflare"];
  const isKept = (glob) => !glob.startsWith("alone/");
  cloudflare.entry = cloudflare.entry.filter(isKept).map((glob) => glob.replace(",trace}", "}"));
  cloudflare.project = cloudflare.project.filter(isKept);
  const browser = data.workspaces["apps/browser-tests"];
  browser.entry = browser.entry.filter((file) => !file.startsWith("alone"));
  // the last strip script to run takes the root's patterns for scripts with it
  const others = readdirSync("scripts").filter(
    (name) => /^strip-.*\.mjs$/.test(name) && name !== "strip-experimental.mjs",
  );
  if (others.length === 0) {
    const root = data.workspaces["."];
    root.entry = root.entry.filter((glob) => !glob.startsWith("scripts/"));
    root.project = root.project.filter((glob) => !glob.startsWith("scripts/"));
    if (root.entry.length === 0) delete root.entry;
  }
});

// ── 4. Leftover references ──────────────────────────────────────────────
const WORDS = [
  "web-experimental",
  "quickdraw-experimental",
  "quickdraw-ui",
  "public/_ui",
  "dev:alone",
  "build:alone",
  "test:alone",
  "alone.config",
  "alone-setup",
  "alone-cloudflare",
  "web-cloudflare/alone",
  "start:alone",
  "ExperimentalSwitch",
  "boardService",
  "boardContract",
  "createBoards",
  "board-keys",
  "board-agent",
  "board-wire",
  "boardTools",
  "BOARD_KEY",
  "inputsService",
  "inputsContract",
];
// A changelog is a historical record, docs/template-chassis.md is about the
// template itself, and the last two name the workspace and the boards until
// `bun install` and `bun run docs:generate`, which init-fork.sh runs next.
const NOT_IN = [
  SELF,
  "scripts/init-fork.sh",
  "CHANGELOG.md",
  "docs/template-chassis.md",
  "bun.lock",
  "docs/api",
];
const leftovers = execSync(
  `git grep -lIiE "${WORDS.join("|")}" -- . ${NOT_IN.map((path) => `":!${path}"`).join(" ")} || true`,
  { encoding: "utf8" },
)
  .split("\n")
  .filter((file) => file !== "" && existsSync(file));
if (leftovers.length > 0) {
  console.error(
    `\n⚠️  references to the quickdraw-ui app remain in:\n   ${leftovers.join("\n   ")}`,
  );
  process.exit(1);
}
console.log("\n✅ The quickdraw-ui app and its boards removed. The standard app is what one gets.");

// Self-delete (one-shot by design)
rmSync(fileURLToPath(import.meta.url));
