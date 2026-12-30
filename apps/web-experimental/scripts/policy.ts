// Which scripts run on the pages of this app: ours, and no others. Each page says so itself, before anything else in
// it, and the browser refuses the rest. So that holds on every server that sends these files. Only whoever has written
// the HTML knows which code stands in there, so this is the last thing that happens to it (build.ts, dev.ts).
import { createHash } from "node:crypto";

/** The code that stands in the HTML itself. With an address it's a file, and with most types it's data. */
function codeIn(html: string): string[] {
  const all = html.matchAll(/<script(?<about>[^>]*)>(?<code>.*?)<\/script>/gsu);
  return [...all].flatMap(({ groups: { about = "", code = "" } = {} }) =>
    /\ssrc=|\stype="(?!module")/u.test(about) ? [] : [code],
  );
}
/** How a policy names each of them: by what is in it, to the letter. For a browser, each line ends with `\n`. */
export const hashesIn = (html: string): readonly string[] =>
  codeIn(html.replaceAll(/\r\n?/gu, "\n")).map(
    (code) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`,
  );

/**
 * Whatever a page gets from somewhere else has to be in here. So an app that needs a script of somebody else's, such as
 * one that counts visits, names its address behind `script-src`, and where that one sends something behind
 * `connect-src`. What has no line at all is refused from this site, too, such as a sound (`media-src`) or a frame
 * (`frame-src`).
 */
const policyFor = (html: string, servers: readonly string[]): string =>
  [
    "default-src 'none'",
    ["script-src 'self'", ...hashesIn(html)].join(" "),
    // quickdraw-ui, to go with a later version: 0.4.1 writes `<style>` elements while a page runs
    "style-src 'self' 'unsafe-inline'",
    // Somebody's picture comes from wherever they have signed in, and a look draws some edges as `data:`
    "img-src 'self' data: https:",
    "font-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    ["connect-src 'self'", ...servers].join(" "),
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");

/** A browser only looks for this one at the very beginning. All else has to stand behind the policy. */
const FIRST = '<meta charset="utf-8" />';
/** This HTML with its policy in it. `api` is the server that it talks to, and `others` are more of them. */
export function withPolicy(html: string, api: string, ...others: readonly string[]): string {
  if (!html.includes(FIRST)) throw new Error(`The HTML has no ${FIRST}`);
  const { origin } = new URL(api);
  const policy = policyFor(html, [origin, origin.replace(/^http/u, "ws"), ...others]);
  const says = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
  return html.replace(FIRST, () => `${FIRST}\n    ${says}`);
}
/** What the policy of a finished page says about scripts, if it stands where it has to. */
export const scriptsIn = (html: string): string | undefined =>
  /^<!doctype html>\s*<html lang="en">\s*<head>\s*<meta charset="utf-8" \/>\s*<meta http-equiv="Content-Security-Policy" content="[^"]*?\b(?<says>script-src [^;"]*)/u.exec(
    html,
  )?.groups?.says;
