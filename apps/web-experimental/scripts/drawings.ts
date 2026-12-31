// A drawing is code only for whoever writes it. A finished build has what quickdraw-ui makes of that, which is plain data
// (its docs/short-text.md, "A drawing as data"). With the code, each page would put its drawing in order and look for
// mistakes whenever it begins. That takes a slow phone 50 ms, and here it has happened by then.
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Plugin } from "esbuild";
import { run } from "./run.ts";

const isDrawn = (file: unknown): file is { readonly default: object } =>
  typeof file === "object" && file !== null && "default" in file;
/**
 * Two words bring along code that only a page with them needs: how a table lines up, and what a list to choose from does.
 * Data has no words, but it still says that they were there. So it asks for that code by itself.
 */
const KITS = { table: '"table":true', choice: '"kind":"choice"' } as const;
async function codeOf(path: string): Promise<string> {
  const file = await run(path);
  if (!isDrawn(file)) throw new Error(`${path} has no drawing`);
  const data = JSON.stringify(file.default);
  const brings = Object.entries(KITS).flatMap(([word, said]) =>
    data.includes(said)
      ? [`import { bringThem as ${word} } from "#${word}-kit";`, `${word}();`]
      : [],
  );
  return [...brings, `export default ${data};`].join("\n");
}
/** A build asks for each of them twice (together.ts). */
const known = new Map<string, ReturnType<typeof codeOf>>();

const DRAW = "@fitzzero/quickdraw-ui/draw";
const WORDS = /^export \{[^}]*\bdrawing\b[^}]*\} from "[^"]+";$/mu;
export const drawnAhead: Plugin = {
  name: "drawings",
  setup(build) {
    build.onLoad({ filter: /\/src\/\w+\/\w+-drawing\.ts$/ }, async ({ path }) => {
      const coming = known.get(path) ?? codeOf(path);
      known.set(path, coming);
      return { contents: await coming, loader: "js" };
    });
    // quickdraw-ui, to go with a later version: only its own files find that code by its name
    build.onResolve({ filter: /^#\w+-kit$/ }, async ({ path: kit, importer, kind, resolveDir }) => {
      if (!importer.endsWith("-drawing.ts")) return undefined;
      const { path } = await build.resolve(DRAW, { kind, resolveDir, pluginData: DRAW });
      return build.resolve(kit, { kind, resolveDir: dirname(path) });
    });
    // quickdraw-ui, to go with a later version: what fills a drawing comes from the same file as all words that one can
    // draw with. A board and the library know every word, and esbuild puts a file into a chunk as a whole. So each page
    // would load all of them, and 17 KB for tables that it doesn't have. What doesn't draw gets that file without them
    build.onResolve({ filter: new RegExp(`^${DRAW}$`) }, async (asked) => {
      const { importer, kind, resolveDir } = asked;
      const isAskedHere = asked.pluginData === DRAW;
      if (isAskedHere || /-(?:drawing|parts)\.ts$/u.test(importer)) return undefined;
      const { path } = await build.resolve(DRAW, { kind, resolveDir, pluginData: DRAW });
      return { path, suffix: "?fill", sideEffects: false };
    });
    build.onLoad({ filter: /\/quickdraw-ui\/dist\/draw\/\w+\.js$/ }, async ({ path, suffix }) => {
      if (suffix !== "?fill") return undefined;
      const all = await readFile(path, "utf8");
      if (!WORDS.test(all)) throw new Error(`${path} has its words in another way by now`);
      return { contents: all.replace(WORDS, "") };
    });
  },
};
