// Makes the Worker and its files out of the web app's finished build: `bun run build:cloudflare` at the root, which
// builds the web app first. It all ends up in apps/web/.open-next, and wrangler.jsonc says where in there.
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { isUserWorkerFirst } from "@opennextjs/cloudflare/overrides/asset-resolver/index";
// ── quickdraw-experimental:start ──
import { FILES } from "@project/web-experimental/ours";
// ── quickdraw-experimental:end ──
import { build } from "esbuild";
import { unstable_readConfig as readConfig } from "wrangler";
import { z } from "zod";

const HERE = resolve(import.meta.dirname, "..");
const WEB = resolve(HERE, "../web");
const OUT = resolve(WEB, ".open-next");
const ASSETS = resolve(OUT, "assets");
const SETTINGS = resolve(HERE, "wrangler.jsonc");

// ── 1. OpenNext ─────────────────────────────────────────────────────────
const openNext = resolve(
  dirname(createRequire(import.meta.url).resolve("@opennextjs/cloudflare")),
  "../cli/index.js",
);
/** Its command works in the web app's folder, and asks nobody anything. */
function run(...args: string[]): void {
  const { status } = spawnSync("node", [openNext, ...args, "--config", SETTINGS], {
    cwd: WEB,
    env: { ...process.env, CI: "1" },
    stdio: "inherit",
  });
  if (status !== 0) process.exit(status ?? 1);
}
run("build", "--skipNextBuild", "--openNextConfigPath", resolve(HERE, "open-next.config.ts"));
// Only copies the prepared pages to the other files. `opennextjs-cloudflare deploy` would do that as well, and it's why
// the deploy can be wrangler's own
run("populateCache", "local");

// ── 2. Next's server, in a module of its own ────────────────────────────
const server = resolve(OUT, "server-functions/default");
await build({
  // OpenNext leaves a line at the second address that only leads to the first one
  entryPoints: [resolve(server, "apps/web/handler.mjs")],
  outfile: resolve(server, "handler.mjs"),
  ...{ allowOverwrite: true, bundle: true, minifyWhitespace: true },
  ...{ format: "esm", platform: "node", target: "esnext", external: ["cloudflare:*"] },
  // Next.js asks for Node's modules with `require`, which no module has by itself
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire("file:///");',
  },
  // What draws the picture below a shared link. It lies beside the server, called by what's in it
  loader: { ".wasm": "copy", ".bin": "copy" },
  plugins: [
    {
      name: "without ?module",
      setup: (one) => {
        one.onResolve({ filter: /\.wasm\?module$/ }, ({ path }) => ({
          path: path.slice(0, path.indexOf("?")),
        }));
      },
    },
  ],
  // It's Discord's code, and OpenNext has said so already
  logOverride: { "duplicate-case": "silent" },
});
rmSync(resolve(server, "apps/web/handler.mjs"));

// ── 3. What goes out without the Worker ─────────────────────────────────
const rule = z.object({ source: z.string(), regex: z.string() });
const header = z.object({ key: z.string(), value: z.string() });
/** What apps/web/next.config.mjs says, as Next.js has written it down. */
const said = z
  .object({
    headers: z.array(rule.extend({ headers: z.array(header) })),
    redirects: z.array(rule),
    rewrites: z.object({ beforeFiles: z.array(rule) }),
  })
  .parse(JSON.parse(readFileSync(resolve(WEB, ".next/routes-manifest.json"), "utf8")));
const everywhere = said.headers.find(({ source }) => source === "/:path*");
if (everywhere === undefined)
  throw new Error("next.config.mjs has no headers for `/:path*` any more");

/** What is called by what's in it, so a browser never has to ask again. */
const KEPT = [
  "/_next/static/",
  // ── quickdraw-experimental:start ──
  `${FILES}/chunks/`,
  // ── quickdraw-experimental:end ──
];
const { run_worker_first: first } = readConfig({ config: SETTINGS }).assets ?? {};
const rules = [...said.headers, ...said.redirects, ...said.rewrites.beforeFiles];
for (const one of readdirSync(ASSETS, { recursive: true, withFileTypes: true })) {
  const address = `/${relative(ASSETS, resolve(one.parentPath, one.name))}`;
  if (!one.isFile() || KEPT.some((folder) => address.startsWith(folder))) continue;
  const own = rules.find((some) => some !== everywhere && new RegExp(some.regex).test(address));
  if (own === undefined || isUserWorkerFirst(first, address)) continue;
  throw new Error(
    `${address} goes out without the Worker, and next.config.mjs has a rule for it ("${own.source}"). ` +
      "So `run_worker_first` in wrangler.jsonc has to name it",
  );
}

const lines = (headers: ReadonlyArray<z.infer<typeof header>>): string[] =>
  headers.map(({ key, value }) => `  ${key}: ${value}`);
const aYear = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
writeFileSync(
  resolve(ASSETS, "_headers"),
  [
    ...["/*", ...lines(everywhere.headers)],
    ...KEPT.flatMap((folder) => ["", `${folder}*`, ...lines(aYear)]),
    "",
  ].join("\n"),
);
