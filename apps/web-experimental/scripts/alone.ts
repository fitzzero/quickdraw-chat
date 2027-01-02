// What makes this app a folder that any server can send by itself, without the standard one: `bun run build:alone`. Each
// page lies where its address says, and two lists beside the pages say the rest. `quickdraw-ui start` reads them, and so
// does Cloudflare (docs/hosts.md of quickdraw-ui).
import { cpSync, writeFileSync } from "node:fs";
import { DOCUMENTS, FILES, PAGES } from "../src/ours.ts";
import { api } from "./parts.ts";
import { BEFORE, OUT, PUBLIC } from "./standard.ts";

/** The folder. `quickdraw-ui start` looks for this one. */
export const DIST = "dist";

const ADDRESSES: readonly (readonly [address: string, file: string])[] = Object.entries({
  ...PAGES,
  ...DOCUMENTS,
});
/** `/chats/[chatId]` has one page for every chat. */
const anyOf = (address: string): string => address.replaceAll(/\[\w+\]/gu, "any");
/** Where a server looks for the HTML with this name (src/ours.ts). The one without an address is for all that nobody has. */
export function fileFor(name: string): string {
  const [address] = ADDRESSES.find(([, file]) => file === name) ?? ["/404"];
  return `${address === "/" ? "/index" : anyOf(address)}.html`;
}

const REDIRECTS = ADDRESSES.filter(([address]) => address.includes("[")).map(
  ([address]) => `${address.replaceAll(/\[(\w+)\]/gu, ":$1")} ${anyOf(address)} 200\n`,
);
/**
 * The same as in the standard app's next.config.mjs, so whoever changes one of them there does it here, too. Two things are
 * only there: the policy that reports, which is for that app's pages, and who may show the game in a frame.
 */
const HEADERS = `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: frame-ancestors 'self'
${FILES}/chunks/*
  Cache-Control: public, max-age=31536000, immutable
/sw.js
  Cache-Control: no-cache, no-store, must-revalidate
  Content-Security-Policy: script-src 'self' ${new URL(api).origin}
`;

/** Puts all into the folder that isn't made of this app's code: the icons, the service worker, and the two lists. */
export function finish(): void {
  const isOfBuild = (path: string): boolean => path === OUT || path === BEFORE;
  cpSync(PUBLIC, DIST, { recursive: true, filter: (from) => !isOfBuild(from) });
  writeFileSync(`${DIST}/_redirects`, REDIRECTS.join(""));
  writeFileSync(`${DIST}/_headers`, HEADERS);
}
