import { execFileSync } from "node:child_process";
import path from "node:path";
import { webUrl } from "@fitzzero/quickdraw-core/testing/browser";
import { API_URL } from "./apps.js";

/**
 * Asks the server for every page, for each file that a page needs, and for all that protects them. So a wrong header
 * stops the run before its first test.
 */
export default function aloneSetup(): void {
  execFileSync(process.execPath, ["scripts/served.ts", webUrl(), API_URL, "--alone"], {
    cwd: path.join(import.meta.dirname, "../web-experimental"),
    stdio: "inherit",
  });
}
