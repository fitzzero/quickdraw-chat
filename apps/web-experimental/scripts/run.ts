// Runs some of the app's own code in Node, as a browser would, for what a build writes ahead.
import { rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

let count = 0;
/** `define` is what the build writes into it. */
export async function run(
  file: string,
  define: Readonly<Record<string, string>> = {},
): Promise<unknown> {
  // Each time under another name, or Node would take the one that it knows already. And a build can run beside this one
  const name = `node_modules/.cache/run-${String(process.pid)}-${String((count += 1))}.mjs`;
  await build({
    ...{ entryPoints: [file], outfile: name, bundle: true, format: "esm", target: "es2022" },
    ...{ define: { ...define }, logLevel: "warning" },
  });
  return import(pathToFileURL(name).href).finally(() => {
    rmSync(name);
  });
}
