// Fewer files for each page. esbuild puts together what exactly the same scripts need. Here ten pages, five looks, the
// boards and the library need a little of everything, so a page would ask for some thirty files, each one packed for
// itself. Now each script also names what every page has, whether it needs that or not, and that is half as many.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { forPages } from "@fitzzero/quickdraw-core/bundler";
import { type BuildOptions, type Plugin, build } from "esbuild";
import { drawnAhead } from "./drawings.ts";
import { ROOT, scriptsFor } from "./written.ts";

type Options = BuildOptions & { readonly metafile: true };
/** Each page loads only the functions of quickdraw-core that it uses, and its drawing as data. */
const EACH: readonly Plugin[] = [forPages.esbuild(), drawnAhead];

/** This only runs where the script of all pages does. So it can name all of that, and nothing begins twice. */
const isPage = (file: string): boolean => /^src\/pages\/[\w-]+-screen\.ts$/u.test(file);
/** Everything else names no code that does something by itself, or the library would open the pages' line to the server. */
const isQuiet = (file: string): boolean => file.includes("/quickdraw-ui/");

/** How a finished build goes about it. It asks esbuild once before that who needs what. */
export async function together(options: Options): Promise<Options> {
  const asks = { write: false, logLevel: "error" } as const;
  const { metafile } = await build({ ...options, plugins: [...EACH], ...asks });
  const { outputs } = metafile;
  const begins = Object.values(outputs).flatMap(({ entryPoint = "" }) =>
    /\.[jt]s$/u.test(entryPoint) ? [entryPoint] : [],
  );
  const pages = begins.filter(isPage).map((page) => {
    const its = scriptsFor([ROOT, page], outputs).map((one) => outputs[one]?.inputs ?? {});
    // What nobody uses of a file doesn't get into any
    const used = its.flatMap(Object.entries).filter(([, { bytesInOutput }]) => bytesInOutput > 0);
    return new Set(used.map(([file]) => file));
  });
  const [some = new Set<string>(), ...others] = pages;
  const shared = [...some].filter(
    (file) => file !== ROOT && existsSync(file) && others.every((page) => page.has(file)),
  );
  const more = new Map(
    begins.map((file) => {
      const isWithAll = file === ROOT || isPage(file);
      return [resolve(file), isWithAll ? shared : shared.filter(isQuiet)] as const;
    }),
  );
  const names: Plugin = {
    name: "together",
    setup(its) {
      its.onLoad({ filter: /\.[jt]s$/ }, async ({ path }) => {
        const files = more.get(path);
        if (files === undefined) return undefined;
        const lines = files.map((file) => `import ${JSON.stringify(resolve(file))};`);
        const contents = [await readFile(path, "utf8"), ...lines].join("\n");
        return { contents, loader: path.endsWith(".ts") ? "ts" : "js" };
      });
    },
  };
  return {
    ...{ ...options, plugins: [names, ...EACH] },
    // Nothing comes out of these lines but the order in the files, and esbuild would say so for each of them
    logOverride: { "ignored-bare-import": "silent" },
  };
}
