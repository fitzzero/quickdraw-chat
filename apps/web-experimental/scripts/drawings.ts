// A drawing is code only for whoever writes it. A finished build has what quickdraw-ui makes of that, which is plain data
// (its docs/short-text.md, "A drawing as data"). With the code, each page would put its drawing in order and look for
// mistakes whenever it begins. That takes a slow phone 50 ms, and here it has happened by then.
import type { Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Plugin } from "esbuild";
import { run } from "./run.ts";

const isDrawn = (file: unknown): file is { readonly default: Tree } =>
  typeof file === "object" && file !== null && "default" in file;
type Data = typeof import("./data.ts");
const isData = (file: unknown): file is Data =>
  typeof file === "object" && file !== null && "writeData" in file;

async function writer(): Promise<Data["writeData"]> {
  const file = await run("scripts/data.ts");
  if (!isData(file)) throw new Error("scripts/data.ts has nothing that writes a drawing");
  return file.writeData;
}
let writes: ReturnType<typeof writer> | undefined;
/**
 * Some words of a drawing bring along code that only a page with them needs: how a table lines up, and what a list to choose
 * from does. Data has no words, so what quickdraw-ui writes here asks for that by itself.
 */
async function codeOf(path: string): Promise<string> {
  const [file, write] = await Promise.all([run(path), (writes ??= writer())]);
  if (!isDrawn(file)) throw new Error(`${path} has no drawing`);
  return write(file.default);
}
/** A build asks for each of them twice (together.ts). */
const known = new Map<string, ReturnType<typeof codeOf>>();

export const drawnAhead: Plugin = {
  name: "drawings",
  setup(build) {
    build.onLoad({ filter: /\/src\/\w+\/\w+-drawing\.ts$/ }, async ({ path }) => {
      const coming = known.get(path) ?? codeOf(path);
      known.set(path, coming);
      return { contents: await coming, loader: "js" };
    });
  },
};
