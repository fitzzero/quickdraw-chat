/**
 * The apps the tests run against, and which pages each of them has. One web
 * server serves them all.
 */

// ── quickdraw-experimental:start ──
import { CHOICE, PAGES as OURS } from "../web-experimental/src/ours.js";

// ── quickdraw-experimental:end ──
/** Every page the tests know, by its address; "[…]" stands for any id. */
export const PAGES = [
  "/",
  "/auth/login",
  "/chats",
  "/chats/[chatId]",
  "/profile",
  "/account",
  "/admin",
  "/admin/[serviceName]",
  // ── quickdraw-game:start ──
  "/game",
  "/scores",
  // ── quickdraw-game:end ──
  /** Any address that no page has. */
  "/nowhere",
] as const;
export type AppPage = (typeof PAGES)[number];

export interface App {
  readonly name: string;
  /**
   * The pages that do what the standard app's do. The tests of the others are
   * left out, and counted as "not built".
   */
  readonly pages: "all" | readonly AppPage[];
  /** Pages that are there, and don't do yet what the standard app's do. */
  readonly begun?: readonly AppPage[];
  // ── quickdraw-experimental:start ──
  /** The cookie of whoever has chosen this app. Nobody needs one for the app that everybody gets. */
  readonly cookie?: typeof CHOICE;
  // ── quickdraw-experimental:end ──
}

export const STANDARD: App = {
  name: "standard",
  pages: "all",
  // ── quickdraw-experimental:start ──
  cookie: CHOICE,
  // ── quickdraw-experimental:end ──
};
// ── quickdraw-experimental:start ──
const begun: readonly AppPage[] = [
  // ── quickdraw-game:start ──
  // a row of its list is no row of a table yet
  "/scores",
  // ── quickdraw-game:end ──
];
/** Which pages it has, only its own table says (src/ours.ts). */
export const QUICKDRAW_UI: App = {
  name: "quickdraw-ui",
  pages: PAGES.filter((page) => page === "/nowhere" || (page in OURS && !begun.includes(page))),
  begun,
};
// ── quickdraw-experimental:end ──

export const APPS: readonly App[] = [
  STANDARD,
  // ── quickdraw-experimental:start ──
  QUICKDRAW_UI,
  // ── quickdraw-experimental:end ──
];

/**
 * The API's address as the build has it (NEXT_PUBLIC_API_URL's fallback,
 * apps/web/src/lib/api.ts). Nothing listens there: each worker's browser is
 * led from it to the worker's own server (fixtures.ts).
 */
export const API_URL = "http://localhost:4000";

/** The web server's address: a free port, which playwright.config.ts reads from its first lines. */
export function webUrl(): string {
  return `http://localhost:${process.env.QD_WEB_PORT ?? "0"}`;
}
