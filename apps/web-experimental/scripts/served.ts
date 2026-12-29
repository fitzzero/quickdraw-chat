// Loads this app's pages from a server that runs, as a browser does, with every script
// that they import: `bun run served http://localhost:3000 http://localhost:4000`. The
// second address is the API's that the pages have to call. And the standard app has to
// come at the same addresses for whoever has chosen that one, and for everybody where only
// that one has a page.
//
// CI asks the web image with it. The pages share files, and nothing would fail for want of
// one of them before somebody opens a page.
import { argv } from "node:process";
import { gzipSync } from "node:zlib";
import { CHOICE, DOCUMENTS, FILES, PAGES, isOurs } from "../src/ours.ts";
import { STANDARD } from "./standard.ts";

const [web = "http://localhost:3000", api = "http://localhost:4000"] = argv.slice(2);

interface Served {
  readonly path: string;
  /** The script that it has to bring along. */
  readonly script: string;
  /** What the build has written there for it (written.ts). */
  readonly file?: string;
}
/** An address for this page: a chat that nobody has is there, too, before its script. */
const pathOf = (address: string): string => address.replaceAll(/\[\w+\]/gu, "any");
const SERVED: readonly Served[] = [
  ...Object.entries(PAGES).map(([address, file]) => ({
    ...{ path: pathOf(address), script: "pages.js", file },
  })),
  { path: "/anywhere", script: "pages.js" },
  ...Object.entries(DOCUMENTS).map(([address, file]) => ({
    ...{ path: pathOf(address), script: `${file}.js` },
  })),
];

/** What a server answers, which has to be of this type. */
async function ask(address: string, type: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(address, init);
  const served = response.headers.get("content-type") ?? "no type";
  if (!response.ok || !served.includes(type)) {
    throw new Error(`${address}: ${type} is missing. It answers ${response.status}, ${served}`);
  }
  return response;
}
const load = async (address: string, type: string): Promise<string> =>
  (await ask(address, type)).text();

/** Loads a script and all that it imports, each of them once. */
async function follow(address: string, scripts: Map<string, string>): Promise<void> {
  if (scripts.has(address)) return;
  scripts.set(address, "");
  const text = await load(address, "javascript");
  scripts.set(address, text);
  const imports = [...text.matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)];
  await Promise.all(imports.map(([, file = ""]) => follow(new URL(file, address).href, scripts)));
}

/** Two apps are there. Whoever wants the one may not get the other one out of a cache. */
function isNotKept(address: string, { headers }: Response): void {
  const [cache = "", vary = ""] = [headers.get("cache-control"), headers.get("vary")].map(
    (words) => words ?? "",
  );
  const asksAgain = cache === "private, no-cache" && /\bcookie\b/iu.test(vary);
  if (!asksAgain && cache !== "private, no-store") {
    throw new Error(`${address} can come out of a cache: "${cache}", and Vary is "${vary}"`);
  }
}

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

// A page in its place would be a script that doesn't run, and the browser would keep it
const missing = `${web}${FILES}/chunks/none.js`;
const { status } = await fetch(missing);
if (status !== 404) throw new Error(`${missing} isn't there, and it answers ${status}`);

// For as long as the server compares an address with its patterns, nobody else gets an answer
const long = `${web}${"/a".repeat(30)}.`;
await fetch(long, { signal: AbortSignal.timeout(1000) }).catch(() => {
  throw new Error(`${long} isn't answered within a second`);
});

for (const { path, script, file } of SERVED) {
  const address = web + path;
  const answer = await ask(address, "html");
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
    // For whoever has chosen the other look
    await load(`${web}${FILES}/first/${file}.glass.0.css`, "css");
    isNotKept(address, answer);
    const chosen = await isStandard(address, { cookie: `${CHOICE.name}=${CHOICE.value}` });
    isNotKept(address, chosen);
    // The standard app's router gets no page that it can't use
    await ask(address, "text/plain", { headers: { rsc: "1" } });
  }
  if (![...scripts.values()].some((text) => text.includes(api))) {
    throw new Error(`${address} was made for another API than ${api}`);
  }
  console.log(`${address}: ${scripts.size} scripts, for the API at ${api}`);
}

const others = STANDARD.map(pathOf).filter((path) => !isOurs(path));
await Promise.all(others.map((path) => isStandard(web + path)));
console.log(`Only the standard app's: ${others.join(", ")}`);
