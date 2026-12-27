/**
 * The apps the tests run against, and which pages each of them has. One web
 * server serves them all, each at a path of its own.
 */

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
  /** What its addresses begin with. */
  readonly path: string;
  /**
   * The pages that do what the standard app's do. The tests of the others are
   * left out, and counted as "not built".
   */
  readonly pages: "all" | readonly AppPage[];
  /** Pages that are there, and don't do yet what the standard app's do. */
  readonly begun?: readonly AppPage[];
  /** One sees nothing of its pages before their script has come. */
  readonly needsScript?: true;
}

export const STANDARD: App = { name: "standard", path: "", pages: "all" };

export const APPS: readonly App[] = [
  STANDARD,
  // ── quickdraw-experimental:start ──
  {
    name: "experimental",
    path: "/experimental",
    pages: ["/", "/auth/login", "/chats", "/nowhere"],
    begun: [
      // until what stands beside a chat is there: its members, and who may do what
      "/chats/[chatId]",
      // ── quickdraw-game:start ──
      // a row of its list is no row of a table yet
      "/scores",
      // ── quickdraw-game:end ──
    ],
    needsScript: true,
  },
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
