// While one develops, the name of a script says what is in it, and in all that it imports. So whatever hasn't
// changed keeps its name, and a page that runs can take in new code beside the old one: both import the same files.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, relative } from "node:path";
import type { BuildResult } from "esbuild";
import { FILES } from "../src/ours.ts";
import type { Late } from "../src/dev/changes.ts";
import type { Outputs } from "./written.ts";

/** A name for all of this together. */
export const nameFor = (...all: readonly string[]): string =>
  createHash("sha256").update(all.join("\n")).digest("hex").slice(0, 12);

export interface Named {
  /** What is at each address. */
  readonly files: ReadonlyMap<string, string>;
  readonly outputs: Outputs;
  /** The code that a page only loads when somebody needs it, by the file that it begins with. */
  readonly late: Readonly<Record<string, Late>>;
}

/** It only says what something looks like. A page that runs can take such a file in the place of another one. */
const isDrawn = (file: string): boolean => /-(?:drawing|parts|look)\.ts$|^src\/looks\//u.test(file);

/**
 * Names all files of a build, which has to have put them into one folder. `says` is what it has written into the
 * code.
 */
export function named(
  { outputFiles, metafile }: BuildResult<{ metafile: true; write: false }>,
  says: string,
): Named {
  const texts = new Map(outputFiles.map(({ path, text }) => [relative("", path), text]));
  const files = new Map<string, string>();
  const outputs: Record<string, Outputs[string]> = {};
  const known = new Map<string, string>();
  const made = (path: string) => metafile.outputs[path] ?? { imports: [], inputs: {} };

  function addressOf(path: string): string {
    const found = known.get(path);
    if (found !== undefined) return found;
    const { entryPoint, imports, inputs } = made(path);
    const kind = path.endsWith(".css") ? "css" : "js";
    let text = (texts.get(path) ?? "").replace(/\n(?:\/\/|\/\*)# sourceMappingURL=.*\s*$/u, "\n");
    const own = imports.map((one) => {
      if (one.external === true) return one;
      const before = `"./${basename(one.path)}"`;
      if (one.kind === "dynamic-import") {
        // The page knows where it is by then (src/dev/changes.ts), so this file stays the same
        const file = JSON.stringify(made(one.path).entryPoint);
        text = text.replaceAll(`import(${before})`, `late(${file})`);
        return one;
      }
      const address = addressOf(one.path);
      text = text.replaceAll(before, JSON.stringify(address));
      return { ...one, path: address };
    });
    const address = `${FILES}/${nameFor(text)}.${kind}`;
    const map = `# sourceMappingURL=${basename(address)}.map`;
    files.set(address, `${text}${kind === "css" ? `/*${map} */` : `//${map}`}\n`);
    files.set(`${address}.map`, texts.get(`${path}.map`) ?? "");
    outputs[address] = { ...(entryPoint !== undefined && { entryPoint }), imports: own, inputs };
    known.set(path, address);
    return address;
  }
  for (const path of texts.keys()) if (!path.endsWith(".map")) addressOf(path);

  /** All that this script imports, by the files of the app's code. */
  function filesIn(address: string, all = new Set<string>()): ReadonlySet<string> {
    const { imports = [], inputs = {} } = outputs[address] ?? {};
    for (const file of Object.keys(inputs)) all.add(file);
    for (const { kind, path, external } of imports) {
      if (kind === "import-statement" && external !== true) filesIn(path, all);
    }
    return all;
  }
  const late = Object.entries(outputs).flatMap(([address, { entryPoint }]) => {
    if (entryPoint === undefined) return [];
    const code = [...filesIn(address)].filter((file) => existsSync(file) && !isDrawn(file)).sort();
    const sources = code.map((file) => readFileSync(file, "utf8"));
    return [[entryPoint, { address, code: nameFor(says, ...sources) }] as const];
  });
  return { files, outputs, late: Object.fromEntries(late) };
}
