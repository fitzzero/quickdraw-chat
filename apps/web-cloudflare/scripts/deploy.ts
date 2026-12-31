// Puts the Worker that scripts/build.ts has made on Cloudflare, and says where one can look at it:
//
//   bun run --cwd apps/web-cloudflare deploy https://your-domain.com
//
// With `--rights` behind it, it only looks whether the token may do all of that. It takes a second, and
// .github/workflows/deploy.yml does it before it builds anything. Both need CLOUDFLARE_API_TOKEN and
// CLOUDFLARE_ACCOUNT_ID.
import { spawn } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { unstable_readConfig as readConfig } from "wrangler";
import { z } from "zod";
import { lackingIn, lookAtRights, nameOf } from "./rights.ts";

const HERE = resolve(import.meta.dirname, "..");
const {
  CLOUDFLARE_ACCOUNT_ID: account = "",
  GITHUB_OUTPUT: outputs,
  GITHUB_SHA: commit = "",
  GITHUB_STEP_SUMMARY: summary,
} = process.env;

/** Also says it in the summary of the run, where nobody has to look for it. */
function say(words: string): void {
  console.log(words);
  if (summary !== undefined) appendFileSync(summary, `- **Web app:** ${words}\n`);
}
function stop(...reasons: readonly string[]): never {
  for (const reason of reasons) {
    console.error(`::error::${reason}`);
    if (summary !== undefined) appendFileSync(summary, `- **Web app:** ${reason}\n`);
  }
  process.exit(1);
}

const [site = "", only] = process.argv.slice(2);
if (!URL.canParse(site)) stop("Say where the site is, such as https://your-domain.com");
const { hostname: host } = new URL(site);
const unset = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"].filter(
  (name) => (process.env[name] ?? "") === "",
);
if (unset.length > 0) {
  stop(
    ...unset.map((name) => `${name} isn't set. For the workflow, it's a secret of the repository.`),
  );
}
const { name: worker = "" } = readConfig({ config: resolve(HERE, "wrangler.jsonc") });

// ── 1. Whether the token may do it ──────────────────────────────────────
const { missing, unknown, routes } = await lookAtRights(account, worker, host);
for (const one of unknown) console.log(`Cloudflare didn't say whether this works. ${one}`);
if (missing.length > 0) stop(...missing);
if (unknown.length === 0)
  console.log(`The token sees the Workers of its account, and ${host}'s routes.`);
if (only === "--rights") process.exit();

// ── 2. The deploy ───────────────────────────────────────────────────────
const folder = mkdtempSync(join(tmpdir(), "deploy-"));
const written = join(folder, "wrangler.ndjson");
let printed = "";
const status = await new Promise<number | null>((done, failed) => {
  // A route, and no custom domain: that one would take the address away from whatever has it (wrangler.jsonc)
  // All that the Worker has here, such as www's: with a token for all domains, wrangler takes away what isn't named
  const route = routes.flatMap((pattern) => ["--route", pattern]);
  // The next deploy knows by this whose Worker it is (sitesOf in rights.ts)
  const message = ["--message", host];
  const tag = commit === "" ? [] : ["--tag", commit.slice(0, 12)];
  const cli = resolve(HERE, "node_modules/wrangler/bin/wrangler.js");
  const args = [cli, "deploy", ...route, ...message, ...tag];
  const wrangler = spawn(process.execPath, args, {
    cwd: HERE,
    env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: written },
    stdio: ["ignore", "pipe", "pipe"],
  });
  /** Goes on to whoever watches, and is read when the deploy has failed. */
  const passOn = (to: NodeJS.WriteStream) => (words: string) => {
    printed += words;
    to.write(words);
  };
  wrangler.stdout.setEncoding("utf8").on("data", passOn(process.stdout));
  wrangler.stderr.setEncoding("utf8").on("data", passOn(process.stderr));
  wrangler.once("error", failed).once("close", done);
});
if (status !== 0) {
  stop(lackingIn(printed) ?? "The deploy failed. wrangler says why, in the lines above this one.");
}

// ── 3. Where one can look at it ─────────────────────────────────────────
const deployed = readFileSync(written, "utf8")
  .split("\n")
  .filter((line) => line !== "")
  .map((line) =>
    z.object({ type: z.literal("deploy"), version_id: z.string() }).safeParse(JSON.parse(line)),
  )
  .find(({ success }) => success)?.data;
rmSync(folder, { recursive: true });
const { result: name } = await nameOf(account);
if (deployed === undefined || name === undefined) {
  say(
    "deployed. Cloudflare's dashboard has the version's own address, at the Worker's deployments.",
  );
} else {
  const own = `https://${deployed.version_id.slice(0, 8)}-${worker}.${name.subdomain}.workers.dev`;
  say(
    `this version has an address of its own, ${own}. Everything is there to look at, but nobody can sign in: the API only lets in ${site}`,
  );
  if (outputs !== undefined) appendFileSync(outputs, `version=${own}\n`);
}
