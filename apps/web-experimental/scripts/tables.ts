// quickdraw-ui, to go with a later version: its word `table` brings along all that a page with one needs, and an app that
// never says it loads nothing of that. But the board and the library know every word, and esbuild puts a file into
// a chunk as a whole. So each page would load 17 KB for tables that it doesn't have. Here the word brings nothing.
// What reads drawings out of a text does it instead, and only the board and the library have that.
import { readFileSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { Plugin } from "esbuild";

const WITH_TABLE = /import \{[^}]*\btable\b[^}]*\} from "@fitzzero\/quickdraw-ui"/u;
/** Once one of our own drawings has a table, the word has to bring it. Then all of this is as quickdraw-ui has it. */
const hasTables = readdirSync("src", { recursive: true, encoding: "utf8" })
  .filter((file) => file.endsWith(".ts"))
  .some((file) => WITH_TABLE.test(readFileSync(`src/${file}`, "utf8")));

const apart: Plugin = {
  name: "tables-apart",
  setup(build) {
    build.onResolve({ filter: /^#table-kit$/ }, ({ importer }) =>
      importer.endsWith("/draw/draw.js") ? { path: "none", namespace: "tables" } : undefined,
    );
    build.onLoad({ filter: /./, namespace: "tables" }, () => ({
      contents: "export const bringThem = () => {};",
    }));
    build.onLoad({ filter: /\/quickdraw-ui\/dist\/code\/read\.js$/ }, async ({ path }) => ({
      contents: `${await readFile(path, "utf8")}
import { bringThem } from "#table-kit";
bringThem();`,
    }));
  },
};
export const tablesApart: readonly Plugin[] = hasTables ? [] : [apart];

/** Another version can have other files, and then nobody would notice that each page loads more again. */
export function checkTables(inputs: readonly string[]): void {
  const its = inputs.find((input) => /\/quickdraw-ui\/dist\/\w+\/tables?\.js$/u.test(input));
  if (hasTables || its === undefined) return;
  throw new Error(`All pages would load ${its}, and none has a table (scripts/tables.ts)`);
}
