// quickdraw-ui, quickdraw-core and the contracts, for `bun run dev` (dev.ts). They are most of the code, and hardly
// ever change. So they're bundled apart from the app's own (bundles.ts), and only once more when something in there
// is new.
import { existsSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { type BuildContext, type Metafile, type Plugin, context } from "esbuild";
import { FILES } from "../src/ours.ts";
import { nameFor } from "./named.ts";
import { OPTIONS, checkReact, root, setting, ui } from "./parts.ts";

const folder = setting("QUICKDRAW_UI");
/**
 * `bun install` puts the quickdraw-ui that package.json names into node_modules. This links the folder in
 * QUICKDRAW_UI there instead, before every build, since any later install puts the other one back.
 */
export function linkFolder(): void {
  if (folder === undefined) return;
  const wanted = resolve(root, folder);
  if (!existsSync(`${wanted}/package.json`)) throw new Error(`QUICKDRAW_UI: nothing in ${wanted}`);
  if (realpathSync(ui) === wanted) return;
  rmSync(ui, { recursive: true });
  symlinkSync(wanted, ui);
}

export const IN_MEMORY = {
  ...OPTIONS,
  write: false,
  sourcemap: true,
  chunkNames: "[hash]",
} as const;
export type Bundle = BuildContext<typeof IN_MEMORY>;
export const filesIn = ({ inputs }: Metafile): string[] => Object.keys(inputs);
/** What bun has installed stays as it is until the next start. */
export const foldersOf = (files: readonly string[]): string[] =>
  files.filter((file) => !file.includes("node_modules/.bun/")).map((file) => dirname(file));

const PACKAGES = "packages";
/** All that the app's code imports from elsewhere. */
const wanted = new Set<string>();
export const elsewhere: Plugin = {
  name: PACKAGES,
  setup(bundle) {
    bundle.onResolve({ filter: /^[^./]/ }, ({ path, kind }) => {
      if (kind === "entry-point") return undefined;
      wanted.add(path);
      return { path: `${FILES}/${PACKAGES}/${path}.js`, external: true };
    });
  },
};
interface Packages {
  readonly files: ReadonlyMap<string, string>;
  /** Another one when anything in there has changed. */
  readonly name: string;
  readonly inputs: readonly string[];
}
/** They're bundled together, so each of them is there once, whichever document asks. */
class PackagesBundle {
  private bundle: { readonly has: string; readonly its: Bundle } | undefined;
  private made: (Packages & { readonly version: number }) | undefined;
  private version = 0;
  private turn: Promise<unknown> = Promise.resolve();

  /** Something in there has changed: a quickdraw-ui that is linked, or the contracts. */
  public forget(): void {
    this.version += 1;
  }
  public now(): Promise<Packages> {
    const made = this.turn.then(() => this.make());
    this.turn = made.catch(() => undefined);
    return made;
  }
  private async make(): Promise<Packages> {
    const [{ version }, each] = [this, [...wanted].sort()];
    const has = each.join();
    const isSame = this.bundle?.has === has;
    if (this.made?.version === version && isSame) return this.made;
    if (this.bundle === undefined || !isSame) {
      await this.bundle?.its.dispose();
      const entryPoints = each.map((path) => ({ in: path, out: path }));
      this.bundle = { has, its: await context({ ...IN_MEMORY, entryPoints, outdir: PACKAGES }) };
    }
    const { outputFiles, metafile } = await this.bundle.its.rebuild();
    checkReact(metafile);
    const files = outputFiles.map(
      ({ path, text }) => [`${FILES}/${relative("", path)}`, text] as const,
    );
    const name = nameFor(...outputFiles.map(({ hash }) => hash));
    this.made = { files: new Map(files), name, inputs: filesIn(metafile), version };
    return this.made;
  }
}
export const packages = new PackagesBundle();
