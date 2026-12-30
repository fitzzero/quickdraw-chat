// All that the scripts take from the standard app, and where they put this one: Next.js sends both, so the files go
// into its `public`. What the pages' own code takes from there comes through src/from-standard. Nothing else reaches
// over.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { FILES } from "../src/ours.ts";

// By this file's own place, because CI starts served.ts somewhere else
const WEB = resolve(import.meta.dirname, "../../web");
/** What its web server sends as it is: the icons, the service worker, and this app. */
const PUBLIC = resolve(WEB, "public");
/** Where a finished build of this app goes. */
export const OUT = `${PUBLIC}${FILES}`;
/** And where it went before. Nothing asks for that any more. */
export const BEFORE = resolve(PUBLIC, "experimental");

/**
 * The addresses of its pages, such as `/chats/[chatId]`. Next.js makes them out of its folders, so that's where
 * they're read.
 */
export const STANDARD: readonly string[] = readdirSync(resolve(WEB, "src/app"), {
  recursive: true,
  encoding: "utf8",
})
  .filter((file) => /(?:^|\/)page\.tsx$/u.test(file))
  .map((file) => `/${file.replace(/\/?page\.tsx$/u, "")}`);

/** The number of its last build, in this folder of it. Before the first one, there's none. */
export function buildIn(folder = ".next"): string | undefined {
  const file = resolve(WEB, folder, "BUILD_ID");
  return existsSync(file) ? readFileSync(file, "utf8") : undefined;
}
/** What the home page says, as one string (parts.ts). */
export function landing(): string {
  const words: unknown = JSON.parse(readFileSync(resolve(WEB, "src/messages/en.json"), "utf8"));
  const isIt = typeof words === "object" && words !== null && "Landing" in words;
  return JSON.stringify(isIt ? words.Landing : {});
}
