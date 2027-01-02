// Loads this app's pages from a server that runs, as a browser does, with every script
// that they import: `bun run served http://localhost:3000 http://localhost:4000`. The
// second address is the API's that the pages have to call. And the standard app has to
// come at the same addresses for whoever has chosen that one. Where only one of the two has
// a page, everybody gets that.
//
// With `--alone`, it's a server that has this app only (alone.ts), and nobody asks for the standard one.
//
// CI asks the web image with it. The pages share files, and nothing would fail for want of
// one of them before somebody opens a page. And a browser keeps those files for a year, so
// it must never get a wrong one.
import { readdirSync } from "node:fs";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { EACH_LOOK, LOOKS } from "../src/looks/names.ts";
import { CHOICE, DEV, DOCUMENTS, FILES, PAGES, isOurs } from "../src/ours.ts";
import { hashesIn, scriptsIn } from "./policy.ts";
import { PUBLIC, STANDARD } from "./standard.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { alone: { type: "boolean", default: false } },
});
const [web = "http://localhost:3000", api = "http://localhost:4000"] = positionals;

interface Served {
  readonly path: string;
  /** What the script is called that it has to bring along, without what is in it. */
  readonly script: string;
  /** What the build has written there for it (written.ts). */
  readonly file?: string;
  /** What the server says, if that isn't 200. */
  readonly status?: number;
}
/** An address for this page: a chat that nobody has is there, too, before its script. */
const pathOf = (address: string): string => address.replaceAll(/\[\w+\]/gu, "any");
const THEIRS = values.alone ? [] : STANDARD.map(pathOf);
const SERVED: readonly Served[] = [
  ...Object.entries(PAGES).map(([address, file]) => ({
    ...{ path: pathOf(address), script: "pages", file },
  })),
  { path: "/anywhere", script: "pages", status: 404 },
  // Only scripts/dev.ts has something there
  { path: DEV.changes, script: "pages", status: 404 },
  ...Object.entries(DOCUMENTS).map(([address, file]) => ({
    ...{ path: pathOf(address), script: file },
  })),
];

interface Asked extends RequestInit {
  readonly status?: number;
}
/** What a server answers, which has to be of this type. For a page, it's asked as a browser asks that opens one. */
async function ask(
  address: string,
  type: string,
  { status = 200, headers, ...init }: Asked = {},
): Promise<Response> {
  const all = new Headers(headers);
  if (type === "html") all.set("accept", "text/html");
  const response = await fetch(address, { ...init, headers: all });
  const served = response.headers.get("content-type") ?? "no type";
  if (response.status !== status || !served.includes(type)) {
    throw new Error(`${address}: ${type} is missing. It answers ${response.status}, ${served}`);
  }
  return response;
}
const cacheOf = ({ headers }: Response): string => headers.get("cache-control") ?? "";
/**
 * What protects whoever gets something from here. Only the part that does it: the game adds to who may show a page in a
 * frame, and a host in front of the server can say more.
 */
const PROTECTS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin",
  "permissions-policy": "camera=()",
  "strict-transport-security": "max-age=",
  "content-security-policy": "frame-ancestors 'self'",
};
function isProtected(address: string, { headers }: Response): void {
  for (const [name, part] of Object.entries(PROTECTS)) {
    const says = headers.get(name);
    if (says?.includes(part) === true) continue;
    throw new Error(`${address} needs "${part}" in ${name}, and that says ${JSON.stringify(says)}`);
  }
}
/** Loads a file whose name says what is in it. A browser keeps it, and asks for it no more. */
async function load(address: string, type: string): Promise<string> {
  const answer = await ask(address, type);
  if (cacheOf(answer) !== "public, max-age=31536000, immutable") {
    throw new Error(`${address} has to be kept for a year, and it says "${cacheOf(answer)}"`);
  }
  isProtected(address, answer);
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
const missing = `${web}${FILES}/chunks/none.js`;
const none = await fetch(missing);
if (none.status !== 404 || !cacheOf(none).includes("no-store")) {
  throw new Error(`${missing} isn't there, and it answers ${none.status}, "${cacheOf(none)}"`);
}

// Each page has one address. Cloudflare takes a slash away by itself where a file has that name, and `any` is one
const slash = `${web}/board/nobodys/`;
const led = new URL((await ask(slash, "html")).url).pathname;
if (led !== "/board/nobodys") {
  throw new Error(`${slash} has to lead to the address without its slash, not to ${led}`);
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

// What lies beside the pages: the icons, and the service worker. That one may be no older than the server, and runs only
// what is from here and from the API
const beside = readdirSync(PUBLIC, { withFileTypes: true }).filter((one) => one.isFile());
for (const { name } of beside) {
  const { status, headers } = await fetch(`${web}/${name}`);
  const type = headers.get("content-type") ?? "no type";
  if (status === 200 && !type.includes("html")) continue;
  throw new Error(`${web}/${name} is missing. It answers ${status}, ${type}`);
}
const worker = await ask(`${web}/sw.js`, "javascript");
const mayRun = worker.headers.get("content-security-policy") ?? "";
if (!cacheOf(worker).includes("no-store")) {
  throw new Error(`${web}/sw.js can come out of a cache: "${cacheOf(worker)}"`);
}
if (!mayRun.includes(`script-src 'self' ${new URL(api).origin}`)) {
  throw new Error(`${web}/sw.js may run something else than it has to: "${mayRun}"`);
}

for (const { path, script, file, status } of SERVED) {
  const address = web + path;
  const answer = await ask(address, "html", { status });
  const html = await answer.text();
  isProtected(address, answer);
  if (values.alone && status === undefined) {
    const cache = cacheOf(answer);
    if (cache !== "public, max-age=0, must-revalidate") {
      throw new Error(`A browser has to ask for ${address} each time, and it says "${cache}"`);
    }
  }
  const named = [...html.matchAll(/(?:src|href)="(\/_ui\/chunks\/[^"]+\.(js|css))"/g)];
  const scripts = new Map<string, string>();
  for (const [, one = "", kind = ""] of named) {
    const asset = new URL(one, web).href;
    if (kind === "js") await follow(asset, scripts);
    else await load(asset, kind);
  }
  if (!named.some(([, one]) => one?.startsWith(`${FILES}/chunks/${script}-`))) {
    throw new Error(`${address} doesn't name the script of ${script}`);
  }
  if (file !== undefined) {
    if (!html.includes(` data-file="${file}"`) || !html.includes(`<div class="qd"`)) {
      throw new Error(`${address} is empty before its script: the server sends another HTML`);
    }
    // One waits for it before one sees anything
    const weight = gzipSync(html).length / 1024;
    if (weight > 20)
      throw new Error(`${address} weighs ${weight.toFixed(1)} KB, and 20 is the most`);
    // For whoever has chosen a look, and for letters of another size. The bones have one for each ink
    const sheets =
      new RegExp(`${FILES}/(chunks/${file}-\\w+)\\.\\$\\{`, "u").exec(html)?.[1] ?? "none";
    for (const look of EACH_LOOK) {
      for (const name of [look === "bones" ? "bone" : look, `letters-${look}`]) {
        await load(`${web}${FILES}/${sheets}.${name}.0.css`, "css");
      }
    }
    if (THEIRS.includes(path)) {
      isNotKept(address, answer);
      isNotKept(address, await isStandard(address, CHOSEN));
    } else if ((await (await ask(address, "html", { headers: CHOSEN })).text()) !== html) {
      throw new Error(`${address} is only ours, and whoever wants the standard app gets another`);
    }
    // The standard app's router gets no page that it can't use
    if (!values.alone) await ask(address, "text/plain", { headers: { rsc: "1" } });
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

const others = THEIRS.filter((path) => !isOurs(path));
await Promise.all(others.map((path) => isStandard(web + path)));
if (others.length > 0) console.log(`Only the standard app's: ${others.join(", ")}`);
