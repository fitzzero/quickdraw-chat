import path from "node:path";
import { fileURLToPath } from "node:url";

const workspaceRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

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
  // Next allows one dev server per dist dir: a second instance (a browser
  // session check) runs beside a developer's with NEXT_DIST_DIR=.next-check
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  transpilePackages: ["@project/shared"],
  output: "standalone",
  // Monorepo: pin the workspace root explicitly — inference fails under
  // `vercel build` (bun symlink layout) and standalone tracing needs it.
  outputFileTracingRoot: workspaceRoot,
  turbopack: { root: workspaceRoot },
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
  // public/experimental. A file there comes before these rules.
  redirects() {
    const lab = "/experimental/lab";
    return Promise.resolve([{ source: lab, destination: `${lab}/index.html`, permanent: false }]);
  },
  rewrites() {
    const page = "/experimental/index.html";
    return Promise.resolve([{ source: "/experimental/:path*", destination: page }]);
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
      // ── quickdraw-experimental:start ──
      // Its files keep their names from deploy to deploy, so a browser has to
      // ask for each one again. Next's own "max-age=0" is not enough: a CDN may
      // raise it (Cloudflare does), and a phone would show the last deploy.
      {
        source: "/experimental/:path*",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
      // ── quickdraw-experimental:end ──
      { source: "/:path*", headers: securityHeaders },
    ]);
  },
};

export default nextConfig;
