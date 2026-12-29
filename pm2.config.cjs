// PM2 process definitions for a server of one's own that fetches a branch, builds
// it and starts it (DEPLOYMENT.md, "Option 3"): production from main, with its
// settings in .env.prod, and a development instance from dev, with .env.dev. Each
// has a clone of its own. In that clone, after a build:
//   pm2 startOrReload pm2.config.cjs --only quickdraw-chat-api,quickdraw-chat-web
//   pm2 startOrReload pm2.config.cjs --only quickdraw-chat-dev-api,quickdraw-chat-dev-web
// ── quickdraw-template:start ──
//
// The template's own development instance runs on the maintainer's home server, and
// no workflow deploys it: telariel's deploy-dev@quickdraw-chat.timer looks for a new
// commit on dev every minute, and builds it in the clone
// ~app-quickdraw-chat/apps/quickdraw-chat-dev. `tel server enable` wrote the
// .env.dev there (telariel projects.json dev_prod_* — 5015 web / 5016 api).
// ── quickdraw-template:end ──
//
// There is deliberately no plain quickdraw-chat-dev app: interactive dev is
// `bun run dev`, and a pm2-supervised watcher would fight it over its ports.
const fs = require("node:fs");
const path = require("node:path");

// The file lives next to this one in the clone that runs the apps (gitignored).
// Absent in interactive checkouts.
function loadEnvFile(name) {
  const file = path.join(__dirname, name);
  if (!fs.existsSync(file)) return {};
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const [, key, value] = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/) ?? [];
    if (key === undefined) continue;
    // as a shell reads it: in quotes or not, and a comment can stand behind it
    const quoted = value.match(/^(['"])(.*?)\1\s*(?:#.*)?$/);
    env[key] = quoted ? quoted[2] : value.replace(/(?:^|\s)#.*$/, "").trim();
  }
  return env;
}
const prodEnv = loadEnvFile(".env.prod");
const devEnv = loadEnvFile(".env.dev");

const api = (name, envFile, env) => ({
  name,
  cwd: __dirname,
  script: "apps/api/dist/index.js",
  env: { ...env, DOTENV_CONFIG_PATH: path.join(__dirname, envFile) },
  max_memory_restart: "1G",
  time: true,
});

const web = (name, port) => ({
  name,
  cwd: path.join(__dirname, "apps/web"),
  script: "node_modules/.bin/next",
  args: `start -H 0.0.0.0 -p ${port}`,
  // Only the port comes from the env file. `next start` serves the build in
  // apps/web/.next as `next build` left it: the NEXT_PUBLIC_* values (the
  // API's URL) and the CSP's API origin are baked in then, so the file's must
  // be in the environment the build runs in, and for .env.dev without its
  // NODE_ENV=development. The API's secrets stay out of this process.
  env: { NODE_ENV: "production" },
  max_memory_restart: "1G",
  time: true,
});

module.exports = {
  apps: [
    // Production, whatever .env.prod says: quickdraw serves no demo sign-in
    // there, and the API refuses to start with its flag.
    api("quickdraw-chat-api", ".env.prod", { ...prodEnv, NODE_ENV: "production" }),
    web("quickdraw-chat-web", prodEnv.FRONTEND_PORT || 3000),
    // Development at runtime: quickdraw serves the mock sign-in only under
    // NODE_ENV development or test, and this IS the dev instance.
    api("quickdraw-chat-dev-api", ".env.dev", {
      ...devEnv,
      NODE_ENV: devEnv.NODE_ENV || "development",
    }),
    web("quickdraw-chat-dev-web", devEnv.FRONTEND_PORT || 5015),
  ],
};
