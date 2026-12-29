// What the landing page lists, as plain data, so that every web app of this
// template can show the same.

/** What the template is built with. */
export const STACK_CHIPS = [
  "Bun",
  "Next.js",
  "MUI",
  "Socket.IO",
  "Prisma",
  // ── quickdraw-game:start ──
  "PixiJS",
  // ── quickdraw-game:end ──
];

/** From nothing to a running app. */
export const CLONE_COMMANDS = [
  "git clone https://github.com/fitzzero/quickdraw-chat my-app",
  "cd my-app && docker-compose up -d",
  "bun install && bun run db:migrate && bun run db:seed",
  "bun run dev",
];

/** Makes a fork one's own. */
export const FORK_COMMAND = "./scripts/init-fork.sh my-app --scope @my";
