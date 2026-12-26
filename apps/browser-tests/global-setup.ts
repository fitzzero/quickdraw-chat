import { existsSync } from "node:fs";
import path from "node:path";
import { setup } from "../api/src/__tests__/utils/global-setup.js";

/** Where Next would keep the pages it answered (`isrFlushToDisk` in apps/web/next.config.mjs). */
const KEPT_PAGES = path.join(import.meta.dirname, "../web/.next-browser/server/route-cache");

/**
 * Makes the migrated database that every worker opens a copy of (cached until a
 * migration changes). After the last test, when every page has been opened, the
 * web server must have written nothing into its build.
 */
export default async function globalSetup(): Promise<() => void> {
  await setup();
  return () => {
    if (!existsSync(KEPT_PAGES)) return;
    throw new Error(
      `The web server kept pages in its build (${KEPT_PAGES}). When turbo brings another build back, it leaves them there, and that version shows pages of this one. isrFlushToDisk in apps/web/next.config.mjs should prevent it. If a server from before that setting wrote them, delete apps/web/.next-browser once.`,
    );
  };
}
