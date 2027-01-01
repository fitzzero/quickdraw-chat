import {
  // ── quickdraw-experimental:start ──
  existsSync,
  // ── quickdraw-experimental:end ──
  rmSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  // ── quickdraw-experimental:start ──
  PHASE_DEVELOPMENT_SERVER,
  // ── quickdraw-experimental:end ──
  PHASE_PRODUCTION_SERVER,
} from "next/constants.js";
// ── quickdraw-experimental:start ──
import { CHOICE, DOCUMENTS, FILES, PAGES, madeAt } from "@project/web-experimental/ours";
// ── quickdraw-experimental:end ──

const appRoot = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.join(appRoot, "../..");

// as src/lib/api.ts reads it: an empty value (a Docker build argument left
// unset) counts as none
const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL;
const API_URL =
  configuredApiUrl === undefined || configuredApiUrl === ""
    ? "http://localhost:4000"
    : configuredApiUrl;
const apiOrigin = new URL(API_URL).origin;
// Socket.IO upgrades to a websocket on the same origin
const apiWsOrigin = apiOrigin.replace(/^http/, "ws");
const isDev = process.env.NODE_ENV !== "production";

// Report-Only CSP: violations log to the browser devtools console without
// blocking anything. Forks tighten it and move it to enforced — see
// .claude/rules/security.md.
// ── quickdraw-experimental:start ──
// It's this app's alone. The other app's pages come with the same headers, but
// each has a stricter policy in its own HTML, and that one is enforced
// (apps/web-experimental/scripts/policy.ts).
// ── quickdraw-experimental:end ──
// ── quickdraw-game:start ──
// The game's CSP pieces (the game client itself needs no wasm and no
// blob: images). They live in their own arrays rather than in alternative
// versions of each directive, because scripts/strip-game.mjs can only DELETE
// lines.
const gameDirectives = [
  // A party's host ticks its world from a Blob worker
  // (apps/web/src/components/game/partyHost.ts), which a hidden tab does
  // not throttle; 'self' keeps the service worker
  "worker-src 'self' blob:",
];
const gameFrameAncestors = [
  // The app runs inside Discord's Activity iframe.
  "https://discord.com",
  "https://*.discord.com",
  "https://*.discordsays.com",
];
// ── quickdraw-game:end ──

/** Join directive tokens, skipping the ones that are absent. */
const directive = (...parts) => parts.filter(Boolean).join(" ");

const cspReportOnly = [
  "default-src 'self'",
  // 'unsafe-inline': Next.js App Router bootstrap scripts (no nonce infra).
  // dev adds 'unsafe-eval' for react-refresh.
  directive("script-src 'self' 'unsafe-inline'", isDev ? "'unsafe-eval'" : ""),
  // MUI/emotion inject inline <style> tags
  "style-src 'self' 'unsafe-inline'",
  // Same-origin assets + the API (REST + Socket.IO websocket)
  `connect-src 'self' ${apiOrigin} ${apiWsOrigin}`,
  // OAuth avatars come from provider CDNs (Google/Discord) — forks should pin
  // https: to their actual avatar hosts
  "img-src 'self' data: https:",
  "font-src 'self' data:",
  // ── quickdraw-game:start ──
  ...gameDirectives,
  // ── quickdraw-game:end ──
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// frame-ancestors is ignored in Report-Only mode (per spec), so this one
// directive ships enforced. Deliberately NO X-Frame-Options: DENY/SAMEORIGIN
// would override frame-ancestors in older browsers and block whoever may embed
// the app by it.
const cspEnforced = directive(
  "frame-ancestors 'self'",
  // ── quickdraw-game:start ──
  ...gameFrameAncestors,
  // ── quickdraw-game:end ──
);

/**
 * What the service worker may run: this site and the API. Its address says where the API is, and any script can write
 * one. Both headers, or the pages' Report-Only policy would report every load of the worker.
 * None in development, where the API of a pod's preview has another address than the one in here.
 */
const workerPolicy = isDev
  ? []
  : ["Content-Security-Policy", "Content-Security-Policy-Report-Only"].map((key) => ({
      key,
      value: `script-src 'self' ${apiOrigin}`,
    }));

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Not every host in front of this server sends HSTS by itself
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Content-Security-Policy", value: cspEnforced },
  { key: "Content-Security-Policy-Report-Only", value: cspReportOnly },
];

// ── quickdraw-experimental:start ──
/**
 * An address such as `/chats/[chatId]`, as Next.js wants it in here. What has
 * a dot in its name is a file.
 *
 * @param {string} address
 */
const sourceOf = (address) => address.replace(/\[(\w+)\]/g, ":$1([^./]+)");
/**
 * Whether this app has that page, too.
 *
 * @param {string} address
 */
const hasPage = (address) => existsSync(path.join(appRoot, "src/app", address, "page.tsx"));

/**
 * The number of this build. The other app's files have it in their addresses
 * (its scripts/build.ts), and so this server knows which ones are its own.
 */
const BUILD = String(Date.now());
/**
 * What a browser keeps for a year without asking again, because it can never be
 * anything else: a file whose name comes from what is in it, and one with this
 * very build in its address. During a deploy, a new page can ask a server that
 * still has the old files. That one would answer `pages.js?v=<new>` with its own
 * `pages.js`, and a browser would have the wrong script for a year. What isn't
 * there at all is a 404, and Next.js lets nobody keep that.
 */
const KEPT = [
  { source: `${FILES}/chunks/:name([^/]+\\.(?:js|woff2))` },
  {
    source: `${FILES}/:name(.+\\.(?:css|js))`,
    has: [{ type: "query", key: "v", value: `${BUILD}\\.\\d+` }],
  },
].map((files) => ({
  ...files,
  headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
}));

/**
 * Where the other app's files come from. In `next dev` its scripts/dev.ts makes
 * each of them when somebody asks, and this server passes them on. So they have
 * the same addresses as in a finished build.
 */
let from = FILES;

/** Whoever has chosen this app. Everybody else gets the other one. */
const isChosen = { type: "cookie", key: CHOICE.name, value: CHOICE.value };
/**
 * Two apps are at this address, so nobody may get one of them out of a cache
 * who wants the other one. Next.js would let everything on the way to a browser
 * keep this app's page for a year. And a browser that shows a page again after
 * Back only asks first when it has to: with the other app, once the cookies are
 * different, and with this one always, because Next.js writes its own `Vary`.
 *
 * @param {string} address
 */
const keptAt = (address) => [
  {
    source: sourceOf(address),
    missing: [isChosen],
    headers: [
      { key: "Cache-Control", value: "private, no-cache" },
      { key: "Vary", value: "Cookie" },
    ],
  },
  {
    source: sourceOf(address),
    has: [isChosen],
    headers: [{ key: "Cache-Control", value: "private, no-store" }],
  },
];
// ── quickdraw-experimental:end ──

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The browser tests' build goes beside a developer's own .next, which a
  // running `next dev` holds (NEXT_DIST_DIR=.next-browser)
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  transpilePackages: ["@project/shared"],
  output: "standalone",
  // Monorepo: both are its root. Next.js would guess it from the lockfiles that it
  // finds on the way up. The standalone server's files keep their places below it,
  // and the web image starts apps/web/server.js there.
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  // Next's dev server refuses pages from other hosts. In a Conveyor pod the page is also
  // opened through a preview, at a host that only Conveyor knows
  ...((process.env.CONVEYOR_WORKSPACE_ID ?? "") === "" ? {} : { allowedDevOrigins: ["**.*.*"] }),
  // Next's own upgrade reminders, which `next dev` also writes into AGENTS.md:
  // upgrades come as pull requests here (docs/upgrades.md)
  experimental: { agentUpgrade: false },
  // The build's type check leaves out the integration tests
  // and the tests' set-up, dom-setup.ts (tsconfig.build.json): they import
  // the API's test set-up across apps, which the web image's pruned workspace
  // (turbo prune @project/web) does not hold. `bun run typecheck` checks them
  // with tsconfig.json.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  // ── quickdraw-experimental:start ──
  generateBuildId: () => BUILD,
  // Two apps have the same addresses. The one that quickdraw-ui draws
  // (apps/web-experimental) is plain files in public/_ui, and everybody gets
  // it who hasn't chosen this one. Its src/ours.ts says which addresses it has.
  redirects() {
    // It was below /experimental, until it got the plain addresses
    const before = "/experimental";
    return Promise.resolve(
      [
        { source: before, destination: "/" },
        // Pages of quickdraw-ui were below the lab, before the app had a library of its own there
        { source: `${before}/lab/:page+`, destination: "/lab" },
        { source: `${before}/:path+`, destination: "/:path+" },
      ].map((way) => ({ ...way, permanent: false })),
    );
  },
  rewrites() {
    const pages = Object.entries({ ...PAGES, ...DOCUMENTS }).map(([address, file]) => ({
      source: sourceOf(address),
      destination: `${from}/${file}.html`,
      // A page that only one app has is there for everybody
      ...(hasPage(address) && { missing: [isChosen] }),
    }));
    return Promise.resolve({
      beforeFiles: [
        // On a page that only this app has, Next.js fetches the pages of its links
        // by script, most of them before anybody presses one. Whatever isn't its own
        // makes it load the page for real, so one line does, and not all of the HTML
        ...pages.map((page) => ({
          ...page,
          has: [{ type: "header", key: "rsc" }],
          destination: `${from}/elsewhere.txt`,
        })),
        ...pages,
        ...(from === FILES ? [] : [{ source: `${FILES}/:path+`, destination: `${from}/:path+` }]),
      ],
      afterFiles: [],
      // What no page has is our "Not Found" (src/app/%5Fui/nowhere). But for a file
      // that isn't there, nobody gets a page: it would be a script that doesn't run.
      // And without "/" in the pattern, or one long address would hold the server
      // for minutes
      fallback: [
        {
          source: "/:path([^./]+)*",
          destination: `${from}/nowhere`,
          missing: [isChosen],
        },
      ],
    });
  },
  // ── quickdraw-experimental:end ──
  headers() {
    return Promise.resolve([
      // ── quickdraw-experimental:start ──
      // In `next dev`, nothing may be older than the code
      ...(from === FILES ? KEPT : []),
      ...Object.keys({ ...PAGES, ...DOCUMENTS })
        .filter(hasPage)
        .flatMap(keptAt),
      // ── quickdraw-experimental:end ──
      { source: "/:path*", headers: securityHeaders },
      {
        // The service worker must revalidate on every load so new versions
        // activate without users hard-refreshing (SWs otherwise cache hard).
        // Behind the rule for everything, or that one's policies would count
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          ...workerPolicy,
        ],
      },
    ]);
  },
};

/**
 * `next start` keeps each page it has answered inside its build, and from then
 * on prefers that copy. Turbo leaves them there when it brings an earlier build
 * back from its cache, and that version would show pages of the one before. So
 * a server starts without them.
 *
 * @param {string} phase
 */
export default function config(phase) {
  // ── quickdraw-experimental:start ──
  if (phase === PHASE_DEVELOPMENT_SERVER) from = madeAt(process.env.PORT) + FILES;
  // ── quickdraw-experimental:end ──
  if (phase === PHASE_PRODUCTION_SERVER) {
    const keptPages = path.resolve(appRoot, nextConfig.distDir, "server/route-cache");
    rmSync(keptPages, { recursive: true, force: true });
  }
  return nextConfig;
}
