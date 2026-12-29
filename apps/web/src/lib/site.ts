/**
 * External links and shared copy for the template. Fork owners: point the
 * links at your own repo/site (init-fork.sh reminds you in its printed next
 * steps).
 */
export const GITHUB_URL = "https://github.com/fitzzero/quickdraw-chat";
export const CORE_NPM_URL = "https://www.npmjs.com/package/@fitzzero/quickdraw-core";

/** What the site is called where people meet it: in a search, below a link, on a home screen. */
export const SITE_NAME = "Quickdraw";
/** The home page's title. */
export const SITE_TITLE = `${SITE_NAME} — Realtime Fullstack Starter`;

/**
 * One-line pitch, shared by the site metadata, the OG image and the manifest.
 *
 * Built from parts because the strip markers only DELETE: the game clause sits
 * between them, so `init-fork.sh --without-game` removes exactly that clause
 * and leaves a sentence that still reads (see scripts/strip-game.mjs).
 */
export const SITE_TAGLINE = [
  "Realtime fullstack starter — typed Socket.IO services, ACL, auth",
  // ── quickdraw-game:start ──
  ", and a multiplayer game foundation",
  // ── quickdraw-game:end ──
  ".",
].join("");

/** The tagline plus its call to action (site metadata). */
export const SITE_TAGLINE_LONG = `${SITE_TAGLINE} Fork it and build.`;

/**
 * The site's public origin, which makes the social previews' URLs (the
 * OpenGraph image) absolute: NEXT_PUBLIC_SITE_URL, else the Vercel
 * project's production domain, else this machine. A bare host (the shape
 * of Vercel's variable) is taken as https. Only a build and a server know it.
 */
export function siteUrl(): URL {
  // an empty value (a Docker build argument left unset) counts as none
  const configured = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ].find((value) => value !== undefined && value !== "");
  if (configured === undefined) return new URL("http://localhost:3000");
  return new URL(/^https?:\/\//iu.test(configured) ? configured : `https://${configured}`);
}
