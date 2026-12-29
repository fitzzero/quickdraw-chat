import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { setup } from "../api/src/__tests__/utils/global-setup.js";

const BUILD = path.join(import.meta.dirname, "../web/.next-browser");
/** Where Next keeps the pages it answered. apps/web/next.config.mjs clears it when a server starts. */
const KEPT_PAGES = "server/route-cache";

/** What the web server wrote into its build since `start`, but for those pages and Next's own cache. */
function writtenElsewhere(start: number): string[] {
  return readdirSync(BUILD, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .filter((file) => statSync(file).mtimeMs > start)
    .map((file) => path.relative(BUILD, file))
    .filter((file) => !file.startsWith(KEPT_PAGES) && !file.startsWith("cache"));
}

/**
 * Makes the migrated database that every worker opens a copy of (cached until a
 * migration changes). And checks that no version of the web app can show pages
 * of another one, though turbo may bring both back into the same folder: what
 * a server keeps there has to be gone when the next one starts.
 */
export default async function globalSetup(): Promise<() => void> {
  const start = Date.now();
  // Where this names a PostgreSQL for the API's own tests, `setup` would prepare that one, and each worker
  // would make the database in memory by itself, all of them in the same file
  delete process.env.TEST_DATABASE_URL;
  await setup();
  // Both checks come after the last test: Next prints its address, which the
  // tests wait for, before it reads next.config.mjs
  return () => {
    // playwright.config.ts left it there before the web server started
    if (existsSync(path.join(BUILD, KEPT_PAGES, "of-another-version"))) {
      throw new Error("next.config.mjs didn't clear the pages that another server had kept.");
    }
    const [file] = writtenElsewhere(start);
    if (file === undefined) return;
    throw new Error(
      `Next keeps something in its build that next.config.mjs doesn't clear: ${file}`,
    );
  };
}
