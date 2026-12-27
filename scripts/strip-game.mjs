#!/usr/bin/env node
/**
 * Remove the entire game foundation from this repo (the game client, GameService,
 * DefinitionService, Discord Activity, overlays, migrations, docs).
 *
 * Called by `init-fork.sh <name> --without-game`, or run standalone:
 *
 *   node scripts/strip-game.mjs
 *
 * Two mechanisms:
 * 1. Delete game-only paths outright.
 * 2. Strip marked blocks from shared files — every game insertion into a
 *    shared file sits between the markers
 *    `── quickdraw-game:start ──` / `── quickdraw-game:end ──`
 *    (any comment syntax). JSON files (en.json, package.json, the
 *    lint baseline, the access snapshot, and .oxlintrc.json, whose JSONC
 *    comments are dropped) get targeted key removal below.
 *
 * Self-deletes on success.
 */

import { execSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);

const START = "── quickdraw-game:start ──";
const END = "── quickdraw-game:end ──";

// ── 1. Whole paths ──────────────────────────────────────────────────────
const DELETE_PATHS = [
  "apps/web/src/app/game",
  "apps/web/src/app/discord",
  "apps/web/src/app/scores",
  "apps/web/src/components/game",
  "apps/web/src/game",
  "apps/web/src/__tests__/game-transport.int.test.tsx",
  // the party's stream hook (useParty is the only reader)
  "apps/web/src/hooks/useNewItems.ts",
  "apps/web/src/components/discord",
  "apps/api/src/services/game",
  "apps/api/src/services/definition",
  "apps/api/src/auth/discord-activity.ts",
  "apps/api/src/auth/guest.ts",
  // its one caller is the party's join (wrong codes a minute)
  "apps/api/src/utils/ttl-cache.ts",
  "apps/api/src/utils/ttl-cache.test.ts",
  "apps/api/src/__tests__/services/game.int.test.ts",
  "apps/api/src/__tests__/services/party.int.test.ts",
  "apps/api/src/__tests__/services/party-boot.int.test.ts",
  "apps/api/src/__tests__/services/__budgets__/game.int.test.ts.json",
  "apps/api/src/__tests__/services/definition.int.test.ts",
  "apps/api/src/__tests__/services/discord-activity.int.test.ts",
  "apps/api/src/__tests__/services/guest-auth.int.test.ts",
  "packages/shared/src/types/game.ts",
  "packages/shared/src/types/definition.ts",
  "packages/shared/src/contracts/game.ts",
  "packages/shared/src/contracts/definition.ts",
  "packages/shared/src/game",
  "packages/bench",
  "apps/api/src/bench",
  "apps/bench-web",
  "apps/browser-tests/game",
  "apps/browser-tests/tests/game.spec.ts",
  "bench-baselines",
  "bench-results",
  "docs/netcode-bench.md",
  "docs/netcode-rd",
  "docs/game-renderer.md",
  ".claude/skills/netcode-rd",
  ".claude/rules/game-patterns.md",
  // ── quickdraw-experimental:start ──
  "apps/web-experimental/src/pages/scores.ts",
  "apps/web-experimental/src/pages/scores-drawing.ts",
  "apps/web-experimental/src/pages/scores-look.ts",
  "apps/web-experimental/src/pages/scores-screen.ts",
  // the best runs are the only query that somebody watches
  "apps/web-experimental/src/watched.ts",
  "apps/web-experimental/src/watched.int.test.ts",
  // ── quickdraw-experimental:end ──
  "docs/api/gameService.md",
  "docs/api/definitionService.md",
];

for (const path of DELETE_PATHS) {
  // lstat, not exists: a dangling symlink is there to delete too
  if (lstatSync(path, { throwIfNoEntry: false }) !== undefined) {
    rmSync(path, { recursive: true, force: true });
    console.log(`  deleted ${path}`);
  }
}

// Game-only migrations (safe: forks start on fresh databases)
const migrationsDir = "packages/db/prisma/migrations";
const gameMigrations = execSync(`ls ${migrationsDir}`, { encoding: "utf8" })
  .split("\n")
  .filter((name) => /_game_foundation$|_definitions$|_guest_users$|_party_worlds$/.test(name));
for (const name of gameMigrations) {
  rmSync(join(migrationsDir, name), { recursive: true });
  console.log(`  deleted ${migrationsDir}/${name}`);
}

// ── 2. Marker-stripped blocks in shared files ───────────────────────────
// Regular files only: the tracked skill and rule links (.claude/) are
// symlinks, dangling in a fresh clone and directories once installed
const tracked = execSync("git ls-files", { encoding: "utf8" })
  .split("\n")
  .filter(Boolean)
  .filter((file) => existsSync(file) && lstatSync(file).isFile());

let strippedCount = 0;
const SELF = "scripts/strip-game.mjs";
for (const file of tracked) {
  // the docstring mentions the markers
  if (file === SELF) continue;
  const content = readFileSync(file, "utf8");
  if (!content.includes(START)) continue;

  const lines = content.split("\n");
  const kept = [];
  let inBlock = false;
  for (const line of lines) {
    if (line.includes(START)) {
      inBlock = true;
      continue;
    }
    if (line.includes(END)) {
      inBlock = false;
      continue;
    }
    if (!inBlock) kept.push(line);
  }
  writeFileSync(file, kept.join("\n"));
  strippedCount++;
  console.log(`  stripped markers in ${file}`);
}

// ── 3. JSON files (no comment markers possible) ─────────────────────────
/**
 * Parses JSON with comments and trailing commas, as .oxlintrc.json is
 * written (oxlint reads JSONC). The file is written back as plain JSON, so
 * its comments are dropped: the formatter then lays it out.
 */
function parseJsonc(text) {
  let json = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      json += char;
      if (char === "\\") {
        i += 1;
        json += text[i] ?? "";
      } else if (char === '"') {
        inString = false;
      }
    } else if (char === "/" && (text[i + 1] === "/" || text[i + 1] === "*")) {
      i = commentEnd(text, i);
    } else {
      if (char === '"') inString = true;
      json += char;
    }
  }
  return JSON.parse(json.replace(/,(\s*[}\]])/g, "$1"));
}

/**
 * Where the comment starting at `start` ends: the last character before a
 * line comment's newline (which stays), or a block comment's closing slash.
 */
function commentEnd(text, start) {
  if (text[start + 1] === "/") {
    const newline = text.indexOf("\n", start);
    return newline === -1 ? text.length : newline - 1;
  }
  const close = text.indexOf("*/", start + 2);
  return close === -1 ? text.length : close + 1;
}

function editJson(path, edit) {
  const data = parseJsonc(readFileSync(path, "utf8"));
  edit(data);
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`  edited ${path}`);
}

editJson("apps/web/src/messages/en.json", (data) => {
  delete data.GamePage;
  delete data.GameHud;
  delete data.GameChat;
  delete data.GameDialog;
  delete data.ScoresPage;
  delete data.DiscordActivity;
  if (data.Nav) {
    delete data.Nav.game;
    delete data.Nav.scores;
  }
  if (data.Landing) {
    delete data.Landing.ctaPlay;
    delete data.Landing.featGameTitle;
    delete data.Landing.featGameDesc;
    delete data.Landing.featGameDetail;
    // Copy that names the game needs replacing, not deleting — these keys
    // are rendered on the landing page.
    data.Landing.subtitle =
      "Typed realtime services, access policies on every row, and a full auth suite — already wired together. Fork it and build the interesting part.";
    data.Landing.featAuthDesc =
      "Google, Discord & GitHub OAuth, revocable sessions, and a mock OAuth flow so local dev never needs real credentials.";
    data.Landing.featAuthDetail =
      "quickdraw's auth routes kit: sessions are JWTs naming revocable database rows, carried in an httpOnly cookie — the same credential authenticates every socket, HTTP call and REST route. The mock OAuth provider runs a genuine code flow against seeded users and refuses to run in production.";
    data.Landing.featAdminDesc =
      "Every service gets an admin CRUD surface for free — no per-service admin pages to build.";
    data.Landing.featAdminDetail =
      "The admin kit adds list/get/create/update/delete to a service in one spread, and the generic /admin UI renders tables and editors from each service's metadata — no per-service admin pages to build. Grants are edited there too.";
    // init-fork.sh self-deletes after it runs, so its copy has to stop
    // describing options the reader no longer has.
    data.Landing.featForkDesc =
      "init-fork.sh renamed the whole identity for this project — app, database and deploy targets — then deleted itself.";
    data.Landing.featForkDetail =
      "One script rewrote databases, display names, deploy service names, the devcontainer, and optionally the backend port and package scope. It verified the result built before it finished.";
  }
  if (data.ProfilePage) {
    data.ProfilePage.displayNameHint = "Your display name is shown to other people in chats.";
  }
});

editJson("apps/web/public/site.webmanifest", (data) => {
  data.description = "Realtime chat starter — typed Socket.IO services, ACL, and auth.";
});

editJson("apps/web/package.json", (data) => {
  delete data.dependencies?.["@discord/embedded-app-sdk"];
  // the game client's renderer
  delete data.dependencies?.["pixi.js"];
});

editJson("package.json", (data) => {
  delete data.scripts?.["bench:netcode"];
  delete data.scripts?.["bench:server"];
  delete data.scripts?.["bench:compare"];
  delete data.scripts?.["bench:play"];
  delete data.scripts?.["bench:web"];
});

editJson("apps/api/package.json", (data) => {
  delete data.scripts?.["bench:netcode"];
  delete data.scripts?.["bench:server"];
  delete data.dependencies?.["@project/bench"];
});

editJson("apps/browser-tests/package.json", (data) => {
  // the game's session compares with the bench's record of the world
  delete data.devDependencies["@project/bench"];
});

// The shared package's tests are the game's (packages/shared/src/game):
// without them its test run would find none, and fail
editJson("packages/shared/package.json", (data) => {
  delete data.scripts?.test;
  delete data.scripts?.["test:unit"];
  delete data.devDependencies?.vitest;
});

// Lint allowances recorded for files DELETE_PATHS removed (a fork that adopted
// a new rule with `quickdraw-lint baseline` has one)
if (existsSync(".quickdraw-lint-baseline.json")) {
  editJson(".quickdraw-lint-baseline.json", (data) => {
    for (const file of Object.keys(data.files ?? {})) {
      if (!existsSync(file)) delete data.files[file];
    }
  });
}

// docs/api/README.md is generated (`bun run docs:generate`, quickdraw-docs)
// and indexes the service pages. Drop the rows of the two whose pages
// DELETE_PATHS just removed; init-fork.sh then generates the whole reference
// again (run `bun run docs:generate` yourself after running this alone), which
// also lays the table out for the services left.
const apiDocsIndex = "docs/api/README.md";
if (existsSync(apiDocsIndex)) {
  const kept = readFileSync(apiDocsIndex, "utf8")
    .split("\n")
    .filter((line) => !/^\| \[(game|definition)Service\]/.test(line))
    .join("\n");
  writeFileSync(apiDocsIndex, kept);
  console.log(`  edited ${apiDocsIndex}`);
}

editJson(".oxlintrc.json", (data) => {
  // The bench and game-client overrides target paths DELETE_PATHS removes.
  data.overrides = (data.overrides ?? []).filter(
    (override) =>
      !override.files?.some((glob) => glob.includes("bench") || glob.includes("apps/web/src/game")),
  );
});

// knip's workspaces for the two DELETE_PATHS removed (the bench's packages)
editJson("knip.json", (data) => {
  delete data.workspaces["apps/bench-web"];
  delete data.workspaces["packages/bench"];
  // quickdraw-docs (docs:generate) loads the contracts with the root's tsx,
  // which knip cannot see once no root script runs it (bench:compare did)
  data.workspaces["."].ignoreDependencies = ["tsx"];
  // The last fork script to run takes the root's script entry with it: each
  // one deletes itself. The project pattern stays for scripts/audit.mjs, the
  // one module left there, whose entry is the root's audit script
  const others = readdirSync("scripts").filter(
    (name) => /^strip-.*\.mjs$/.test(name) && name !== "strip-game.mjs",
  );
  if (others.length === 0) {
    const root = data.workspaces["."];
    root.entry = root.entry.filter((glob) => !glob.startsWith("scripts/"));
    if (root.entry.length === 0) delete root.entry;
  }
});

// The access snapshot records the game's cells beside the others: the game's
// and the definitions' methods and rows, and the world chat's join. A fork
// without the game records none, and under CI a removed cell fails the
// suite: drop them, as a local run of the suite would.
const accessSnapshot =
  "apps/api/src/__tests__/services/__access__/access-snapshot.int.test.ts.json";
const gameCell = /^(gameService|definitionService)\b|^chatService\.joinWorldChat\b/;
if (existsSync(accessSnapshot)) {
  editJson(accessSnapshot, (data) => {
    for (const cells of [data.methods, data.subscriptions, data.collections]) {
      for (const key of Object.keys(cells ?? {})) {
        if (gameCell.test(key)) delete cells[key];
      }
    }
  });
}

// ── 4. Leftover-reference sanity ────────────────────────────────────────
// Deliberate survivors. Each one is generic code or copy that merely reads as
// game-adjacent; deleting them would be a regression, not a cleanup.
const LEFTOVER_ALLOWLIST = new Set([
  // Structural probe for the guest-auth field. The hook stays generic: the
  // field only exists when the guest-auth feature does, and the comment above
  // it says so.
  "apps/web/src/hooks/useFilteredNavigation.ts",
  // A changelog is a historical record. Entries stay as they were written.
  "CHANGELOG.md",
]);

// The workspace packages DELETE_PATHS removes, by folder and by name: a
// command that still names one fails (turbo stops at an unknown --filter)
const DELETED_PACKAGES = DELETE_PATHS.filter((path) => /^(apps|packages)\/[^/]+$/.test(path));

const LEFTOVER_PATTERN = [
  ...DELETED_PACKAGES,
  ...DELETED_PACKAGES.map((path) => `@project/${basename(path)}`),
  "quickdraw-game",
  "gameService",
  "definitionService",
  "GameCanvas",
  "bench:netcode",
  "bench:play",
  "multiplayer game",
  "Discord Activity",
  "discord-activity",
  "createGameRuntime",
  "game-renderer",
  "high-scores",
].join("\\|");

// docs/api is generated from the contracts, whose game-only methods (the chat
// service's joinWorldChat) are gone now: init-fork.sh generates it again next
// (as whoever runs this script alone must, with `bun run docs:generate`).
// bun.lock names the deleted packages until the next `bun install`, which
// init-fork.sh runs too.
const leftovers = execSync(
  `git grep -lIi "${LEFTOVER_PATTERN}" -- . ":!scripts/strip-game.mjs" ":!scripts/init-fork.sh" ":!docs/api" ":!bun.lock" || true`,
  { encoding: "utf8" },
)
  .split("\n")
  .filter(Boolean)
  .filter((file) => existsSync(file))
  .filter((file) => !LEFTOVER_ALLOWLIST.has(file));

if (leftovers.length > 0) {
  console.error("\n⚠️  game references remain in:");
  for (const file of leftovers) console.error(`   ${file}`);
  process.exit(1);
}

console.log(`\n✅ Game foundation removed (${strippedCount} shared files cleaned).`);

// Self-delete (one-shot by design)
rmSync(fileURLToPath(import.meta.url));
