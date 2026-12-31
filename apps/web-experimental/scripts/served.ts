// Loads this app's pages from a server that runs, as a browser does, with every script
// that they import: `bun run served http://localhost:3000 http://localhost:4000`. The
// second address is the API's that the pages have to call. And the standard app has to
// come at the same addresses for whoever has chosen that one. Where only one of the two has
// a page, everybody gets that.
//
// CI asks the web image with it. The pages share files, and nothing would fail for want of
// one of them before somebody opens a page. And a browser keeps those files for a year, so
// it must never get a wrong one.
import { argv } from "node:process";
import { gzipSync } from "node:zlib";
import { EACH_LOOK, LOOKS } from "../src/looks/names.ts";
import { CHOICE, DEV, DOCUMENTS, FILES, PAGES, isOurs } from "../src/ours.ts";
import { hashesIn, scriptsIn } from "./policy.ts";
import { STANDARD } from "./standard.ts";

const [web = "http://localhost:3000", api = "http://localhost:4000"] = argv.slice(2);

interface Served {
  readonly path: string;
  /** The script that it has to bring along. */
  readonly script: string;
  /** What the build has written there for it (written.ts). */
  readonly file?: string;
  /** What the server says, if that isn't 200. */
  readonly status?: number;
}
/** Where every sign-in comes back to. It loads no script, so it's looked at by itself. */
const BACK = "/auth/callback";
/** An address for this page: a chat that nobody has is there, too, before its script. */
const pathOf = (address: string): string => address.replaceAll(/\[\w+\]/gu, "any");
const THEIRS = STANDARD.map(pathOf);
const SERVED: readonly Served[] = [
  ...Object.entries(PAGES).map(([address, file]) => ({
    ...{ path: pathOf(address), script: "pages.js", file },
  })),
  { path: "/anywhere", script: "pages.js", status: 404 },
  // Only scripts/dev.ts has something there
  { path: DEV.changes, script: "pages.js", status: 404 },
  ...Object.entries(DOCUMENTS)
    .filter(([address]) => address !== BACK)
    .map(([address, file]) => ({ path: pathOf(address), script: `${file}.js` })),
];

interface Asked extends RequestInit {
  readonly status?: number;
}
/** What a server answers, which has to be of this type. */
async function ask(
  address: string,
  type: string,
  { status = 200, ...init }: Asked = {},
): Promise<Response> {
  const response = await fetch(address, init);
  const served = response.headers.get("content-type") ?? "no type";
  if (response.status !== status || !served.includes(type)) {
    throw new Error(`${address}: ${type} is missing. It answers ${response.status}, ${served}`);
  }
  return response;
}
const cacheOf = ({ headers }: Response): string => headers.get("cache-control") ?? "";
/** Loads a file that has its version in its address. A browser keeps it, and asks for it no more. */
async function load(address: string, type: string): Promise<string> {
  const answer = await ask(address, type);
  if (cacheOf(answer) !== "public, max-age=31536000, immutable") {
    throw new Error(`${address} has to be kept for a year, and it says "${cacheOf(answer)}"`);
  }
  return answer.text();
}

/** Loads a script and all that it imports, each of them once. */
async function follow(address: string, scripts: Map<string, string>): Promise<void> {
  if (scripts.has(address)) return;
  scripts.set(address, "");
  const text = await load(address, "javascript");
  scripts.set(address, text);
  const imports = [...text.matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)];
  await Promise.all(imports.map(([, file = ""]) => follow(new URL(file, address).href, scripts)));
}

/** Nothing in there is only for `bun run dev` (src/dev). A page would ask for the next change forever, and get none. */
function isFinished(address: string, text: string): void {
  const found = Object.values(DEV).find((one) => text.includes(one));
  if (found === undefined) return;
  throw new Error(`${address} has "${found}" in it, which is only there while one develops`);
}

/**
 * The browser runs what is ours, and nothing else, because the page itself says what that is. So the policy has to stand
 * before all code, and our code has to come as the build has written it. What somebody else adds is refused anyway.
 */
function runsOnlyOurs(address: string, html: string): void {
  const policy = scriptsIn(html);
  if (policy === undefined) throw new Error(`${address} has no policy, or something before it`);
  if (policy.includes("'unsafe-")) throw new Error(`${address} runs any code at all: ${policy}`);
  const there = hashesIn(html);
  const named = policy.split(" ").filter((word) => word.startsWith("'sha256-"));
  if (named.length > 0 && named.every((hash) => there.includes(hash))) return;
  throw new Error(`${address} has other code in it than the build has written, and that's refused`);
}

/** Two apps are there. Whoever wants the one may not get the other one out of a cache. */
function isNotKept(address: string, answer: Response): void {
  const [cache, vary] = [cacheOf(answer), answer.headers.get("vary") ?? ""];
  const asksAgain = cache === "private, no-cache" && /\bcookie\b/iu.test(vary);
  if (!asksAgain && cache !== "private, no-store") {
    throw new Error(`${address} can come out of a cache: "${cache}", and Vary is "${vary}"`);
  }
}

/** So somebody asks who has chosen the standard app. */
const CHOSEN = { cookie: `${CHOICE.name}=${CHOICE.value}` };
/** The standard app is there, with a cookie or without. */
async function isStandard(
  address: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  const answer = await ask(address, "html", { headers });
  if ((await answer.text()).includes(`${FILES}/`)) {
    throw new Error(`${address} has to be the standard app's, and it's ours`);
  }
  return answer;
}

// Whatever isn't there is a 404, and nobody keeps that: during a deploy, a new page can ask an old server.
// A page in its place would be a script that doesn't run
const home = await (await ask(`${web}/`, "html")).text();
const [, version = "none"] = /pages\.js\?v=([\d.]+)/.exec(home) ?? [];
for (const missing of ["chunks/none.js", `none.js?v=${version}`]) {
  const address = `${web}${FILES}/${missing}`;
  const answer = await fetch(address);
  if (answer.status !== 404 || !cacheOf(answer).includes("no-store")) {
    const says = `${answer.status}, "${cacheOf(answer)}"`;
    throw new Error(`${address} isn't there, and it answers ${says}`);
  }
}
// And that server has a file of the same name, which isn't the one that the page means
const another = `${web}${FILES}/pages.js?v=1.1`;
const kept = cacheOf(await ask(another, "javascript"));
if (!/^public, max-age=0(?:, must-revalidate)?$/u.test(kept)) {
  throw new Error(`${another} is of another build, and a browser can keep it: "${kept}"`);
}

// For as long as the server compares an address with its patterns, nobody else gets an answer
const long = `${web}${"/a".repeat(30)}.`;
await fetch(long, { signal: AbortSignal.timeout(1000) }).catch(() => {
  throw new Error(`${long} isn't answered within a second`);
});

// The letters that a look brings along. Its script is among those that the pages import
for (const { letters = {} } of Object.values(LOOKS)) {
  for (const one of Object.values(letters)) await load(`${web}${FILES}/${one}`, "font/woff2");
}

for (const { path, script, file, status } of SERVED) {
  const address = web + path;
  const answer = await ask(address, "html", { status });
  const html = await answer.text();
  const named = [...html.matchAll(/(?:src|href)="(\/_ui\/[^"]+\.(js|css)\?[^"]+)"/g)];
  const scripts = new Map<string, string>();
  for (const [, one = ""] of html.matchAll(/rel="modulepreload" href="([^"]+)"/g)) {
    await follow(new URL(one, web).href, scripts);
  }
  for (const [, one = "", kind = ""] of named) {
    const asset = new URL(one, web).href;
    if (kind === "js") await follow(asset, scripts);
    else await load(asset, kind);
  }
  if (!named.some(([, one]) => one?.startsWith(`${FILES}/${script}?`))) {
    throw new Error(`${address} doesn't name ${script}`);
  }
  if (file !== undefined) {
    if (!html.includes(` data-file="${file}"`) || !html.includes(`<div class="qd"`)) {
      throw new Error(`${address} is empty before its script: next.config.mjs sends another HTML`);
    }
    // One waits for it before one sees anything
    const weight = gzipSync(html).length / 1024;
    if (weight > 20)
      throw new Error(`${address} weighs ${weight.toFixed(1)} KB, and 20 is the most`);
    // For whoever has chosen a look, and for letters of another size. The bones have one for each ink
    for (const look of EACH_LOOK) {
      for (const name of [look === "bones" ? "bone" : look, `letters-${look}`]) {
        await load(`${web}${FILES}/first/${file}.${name}.0.css?v=${version}`, "css");
      }
    }
    if (THEIRS.includes(path)) {
      isNotKept(address, answer);
      isNotKept(address, await isStandard(address, CHOSEN));
    } else if ((await (await ask(address, "html", { headers: CHOSEN })).text()) !== html) {
      throw new Error(`${address} is only ours, and whoever wants the standard app gets another`);
    }
    // The standard app's router gets no page that it can't use
    await ask(address, "text/plain", { headers: { rsc: "1" } });
  }
  runsOnlyOurs(address, html);
  isFinished(address, html);
  for (const [one, text] of scripts) isFinished(one, text);
  if (![...scripts.values()].some((text) => text.includes(api))) {
    throw new Error(`${address} was made for another API than ${api}`);
  }
  // What draws it comes later, and until then the browser does. So nobody would ever see that it's missing
  if (![...scripts.values()].some((text) => text.includes('"webgl2"'))) {
    throw new Error(`${address} never gets what draws it`);
  }
  console.log(`${address}: ${scripts.size} scripts, for the API at ${api}`);
}

// Each app has a page of its own there. Only the standard one loads Next.js for it
for (const [whose, headers, loadsNext] of [
  ["ours", {}, false],
  ["the standard app's", CHOSEN, true],
] as const) {
  const address = web + BACK;
  const answer = await ask(address, "html", { headers });
  isNotKept(address, answer);
  const html = await answer.text();
  if (html.includes("/_next/") !== loadsNext) {
    throw new Error(`${address} has to be ${whose}, and it's the other app's`);
  }
  if (!loadsNext) runsOnlyOurs(address, html);
  console.log(`${address}: ${whose}`);
}

const others = THEIRS.filter((path) => !isOurs(path));
await Promise.all(others.map((path) => isStandard(web + path)));
console.log(`Only the standard app's: ${others.join(", ")}`);
