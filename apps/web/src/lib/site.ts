/** The site's links to elsewhere, and what it says of itself where people meet it. */
export const GITHUB_URL = "https://github.com/fitzzero/quickdraw-starter";
export const CORE_NPM_URL = "https://www.npmjs.com/package/@fitzzero/quickdraw-core";
/**
 * The picture below a link to the site, 1200 by 630, in `public`. Other sites keep it for weeks by its address, so a
 * new picture best gets a new name.
 */
export const SITE_PICTURE = "/shared-link.png";

/** What the site is called where people meet it: in a search, below a link, on a home screen. */
export const SITE_NAME = "Quickdraw";
/** The home page's title. */
export const SITE_TITLE = `${SITE_NAME} — Realtime Fullstack Starter`;

/**
 * One-line pitch, shared by the site metadata and the manifest.
 * ── quickdraw-game:start ──
 *
 * Built from parts because the strip markers only DELETE: the game clause sits
 * between them, so scripts/strip-game.mjs removes exactly that clause and
 * leaves a sentence that still reads.
 * ── quickdraw-game:end ──
 */
const SITE_TAGLINE = [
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
 * OpenGraph image) absolute: NEXT_PUBLIC_SITE_URL, else this machine. A bare
 * host is taken as https. Only a build and a server know it.
 */
export function siteUrl(): URL {
  // an empty value (a Docker build argument left unset) counts as none
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured === undefined || configured === "") return new URL("http://localhost:3000");
  return new URL(/^https?:\/\//iu.test(configured) ? configured : `https://${configured}`);
}
