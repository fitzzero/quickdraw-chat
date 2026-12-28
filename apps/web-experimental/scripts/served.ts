// Loads this app's pages from a server that runs, as a browser does, with every script
// that they import: `bun run served http://localhost:3000 http://localhost:4000`. The
// second address is the API's that the pages have to call.
//
// CI asks the web image with it. The pages share files, and nothing would fail for want of
// one of them before somebody opens a page.
import { argv } from "node:process";
import { gzipSync } from "node:zlib";

const [web = "http://localhost:3000", api = "http://localhost:4000"] = argv.slice(2);

/**
 * Each page's address, the script that it has to bring along, and what the build has written there for
 * it (written.ts).
 */
const PAGES: Readonly<Record<string, readonly [script: string, file?: string]>> = {
  "": ["pages.js", "home"],
  "/chats": ["pages.js", "chats"],
  "/chats/any": ["pages.js", "chat"],
  "/auth/login": ["pages.js", "signin"],
  "/account": ["pages.js", "account"],
  "/profile": ["pages.js", "profile"],
  // ── quickdraw-game:start ──
  "/scores": ["pages.js", "scores"],
  // ── quickdraw-game:end ──
  "/anywhere": ["pages.js"],
  "/board": ["boards.js"],
  "/board/any": ["board.js"],
  "/lab": ["lab.js"],
};

async function load(address: string, type: string): Promise<string> {
  const response = await fetch(address);
  const served = response.headers.get("content-type") ?? "no type";
  if (!response.ok || !served.includes(type)) {
    throw new Error(`${address}: ${type} is missing. It answers ${response.status}, ${served}`);
  }
  return response.text();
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

// A page in its place would be a script that doesn't run, and the browser would keep it
const missing = `${web}/experimental/chunks/none.js`;
const { status } = await fetch(missing);
if (status !== 404) throw new Error(`${missing} isn't there, and it answers ${status}`);

// For as long as the server compares an address with its patterns, nobody else gets an answer
const long = `${web}/experimental${"/a".repeat(30)}.`;
await fetch(long, { signal: AbortSignal.timeout(1000) }).catch(() => {
  throw new Error(`${long} isn't answered within a second`);
});

for (const [page, [script, file]] of Object.entries(PAGES)) {
  const address = `${web}/experimental${page}`;
  const html = await load(address, "html");
  const named = [...html.matchAll(/(?:src|href)="(\/experimental\/[^"]+\.(js|css)\?[^"]+)"/g)];
  const scripts = new Map<string, string>();
  for (const [, path = ""] of html.matchAll(/rel="modulepreload" href="([^"]+)"/g)) {
    await follow(new URL(path, web).href, scripts);
  }
  for (const [, path = "", kind = ""] of named) {
    const asset = new URL(path, web).href;
    if (kind === "js") await follow(asset, scripts);
    else await load(asset, kind);
  }
  if (!named.some(([, path]) => path?.startsWith(`/experimental/${script}?`))) {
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
    await load(`${web}/experimental/first/${file}.glass.0.css`, "css");
  }
  if (![...scripts.values()].some((text) => text.includes(api))) {
    throw new Error(`${address} was made for another API than ${api}`);
  }
  console.log(`${address}: ${scripts.size} scripts, for the API at ${api}`);
}
