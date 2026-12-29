// The addresses of the standard app's pages, such as `/chats/[chatId]`. Next.js makes them out of its
// folders, so that's where they're read.
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

const folder = resolve(import.meta.dirname, "../../web/src/app");
export const STANDARD: readonly string[] = readdirSync(folder, {
  recursive: true,
  encoding: "utf8",
})
  .filter((file) => /(?:^|\/)page\.tsx$/u.test(file))
  .map((file) => `/${file.replace(/\/?page\.tsx$/u, "")}`);
