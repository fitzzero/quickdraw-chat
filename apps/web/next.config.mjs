import { rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PHASE_PRODUCTION_SERVER } from "next/constants.js";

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
// The game's CSP pieces (the game client itself needs no wasm and no
// blob: images). Each array empties when `init-fork.sh --without-game`
// strips its marker block, which drops those tokens from the policy (see
// scripts/strip-game.mjs). The markers can only DELETE lines, so the
// removable parts live in their own arrays rather than in alternative
// versions of each directive.
/** @type {string[]} */
const gameDirectives = [
  // ── quickdraw-game:start ──
  // A party's host ticks its world from a Blob worker
  // (apps/web/src/components/game/partyHost.ts), which a hidden tab does
  // not throttle; 'self' keeps the service worker
  "worker-src 'self' blob:",
  // ── quickdraw-game:end ──
];
/** @type {string[]} */
const gameFrameAncestors = [
  // ── quickdraw-game:start ──
  // The app runs inside Discord's Activity iframe.
  "https://discord.com",
  "https://*.discord.com",
  "https://*.discordsays.com",
  // ── quickdraw-game:end ──
];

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
  ...gameDirectives,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// frame-ancestors is ignored in Report-Only mode (per spec), so this one
// directive ships enforced. Deliberately NO X-Frame-Options: DENY/SAMEORIGIN
// would override frame-ancestors in older browsers and block the embedding
// contexts below.
const cspEnforced = directive("frame-ancestors 'self'", ...gameFrameAncestors);

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // Vercel already sends HSTS on its domains (harmless duplicate);
  // self-hosted `next start` deployments need this copy.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Content-Security-Policy", value: cspEnforced },
  { key: "Content-Security-Policy-Report-Only", value: cspReportOnly },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The browser tests' build goes beside a developer's own .next, which a
  // running `next dev` holds (NEXT_DIST_DIR=.next-browser)
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  transpilePackages: ["@project/shared"],
  output: "standalone",
  // Monorepo: pin the workspace root explicitly — inference fails under
  // `vercel build` (bun symlink layout) and standalone tracing needs it.
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
  // Next's dev server refuses pages from other hosts. In a Conveyor pod the page is also
  // opened through a preview, at a host that only Conveyor knows
  ...((process.env.CONVEYOR_WORKSPACE_ID ?? "") === "" ? {} : { allowedDevOrigins: ["**.*.*"] }),
  // Next's own upgrade reminders, which `next dev` also writes into AGENTS.md:
  // upgrades come as pull requests here (docs/upgrades.md)
  experimental: { agentUpgrade: false },
  // The build's type check leaves out the integration tests
  // (tsconfig.build.json): they import the API's test set-up across apps,
  // which the web image's pruned workspace (turbo prune @project/web) does
  // not hold. `bun run typecheck` checks them with tsconfig.json.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  // ── quickdraw-experimental:start ──
  // The experimental app (apps/web-experimental) is static files in
  // public/experimental. A file there comes before the rewrite, and one that
  // isn't there is a 404: a page in the place of a script stays in the
  // browser's cache.
  redirects() {
    // Pages of quickdraw-ui were below the lab, before this app had a library of its own there
    const lab = "/experimental/lab";
    return Promise.resolve([{ source: `${lab}/:page+`, destination: lab, permanent: false }]);
  },
  rewrites() {
    const page = (address, file) => ({
      source: `/experimental${address}`,
      destination: `/experimental/${file}.html`,
    });
    return Promise.resolve([
      page("/board", "boards"),
      page("/board/:id", "board"),
      page("/lab", "lab"),
      // Each of the app's own pages has an HTML of its own (`file` in its src/pages/addresses.ts)
      page("", "home"),
      page("/chats", "chats"),
      page("/chats/:id([^./]+)", "chat"),
      page("/auth/login", "signin"),
      page("/account", "account"),
      page("/profile", "profile"),
      // ── quickdraw-game:start ──
      page("/scores", "scores"),
      // ── quickdraw-game:end ──
      // Without "/" in there, or one long address would hold the server for minutes
      page("/:path([^./]+)*", "pages"),
    ]);
  },
  // ── quickdraw-experimental:end ──
  headers() {
    return Promise.resolve([
      {
        // The service worker must revalidate on every load so new versions
        // activate without users hard-refreshing (SWs otherwise cache hard)
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      { source: "/:path*", headers: securityHeaders },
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
  if (phase === PHASE_PRODUCTION_SERVER) {
    const keptPages = path.resolve(appRoot, nextConfig.distDir, "server/route-cache");
    rmSync(keptPages, { recursive: true, force: true });
  }
  return nextConfig;
}
