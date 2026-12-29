// What `bun run dev` makes of the app's own code (dev.ts): each document by itself, and only when somebody has it open.
// It all stays in memory. A change takes some 50 ms, because esbuild knows what it has read before, and because the
// packages are apart (packages.ts).
import { context } from "esbuild";
import type { Written } from "../src/pages/written.ts";
import { withLook } from "./looks.ts";
import { type Named, nameFor, named } from "./named.ts";
import { type Bundle, IN_MEMORY, elsewhere, filesIn, linkFolder, packages } from "./packages.ts";
import { DOCUMENTS, type DocumentName, checkReact, defined, documentOf, filesOf } from "./parts.ts";
import { pageHtml, pagesIn, sheetsOf } from "./written.ts";

/** Which build the HTML and the code are from. Here both always come from the same one. */
const BUILT = "dev";
interface Build extends Pick<Named, "late"> {
  /** What is at each address, for a document as for its packages. */
  readonly files: ReadonlyMap<string, string>;
  /** Another one when the document has to load anew: its HTML, or what it can't begin without. */
  readonly name: string;
  /** Runs what all pages begin with, as far as that goes without a browser. It throws when there's a mistake. */
  readonly tries: () => Promise<unknown>;
  /** The HTML of the document, or of one of its pages, and the style sheets for its first picture. */
  readonly html: (page?: Page) => Promise<string>;
  readonly sheet: (page: Page, file: string) => Promise<string | undefined>;
  /** All files that it's made of, the app's own ones and those of the packages. */
  readonly inputs: { readonly own: readonly string[]; readonly packages: readonly string[] };
}
interface Page {
  readonly address: string;
}

/** Does it when somebody needs it, and only once. */
function once<T>(does: () => T): () => T {
  let done: { readonly is: T } | undefined;
  return () => (done ??= { is: does() }).is;
}

/** One document of the app, with all code that it can load. */
export class DocumentBundle {
  public readonly name: DocumentName;
  private bundle: Bundle | undefined;
  private says = "";

  constructor(name: DocumentName) {
    this.name = name;
  }

  /** Finds out which packages it needs, too. */
  public async rebuild(): Promise<Named & { readonly inputs: readonly string[] }> {
    const define = defined(true, BUILT);
    const says = JSON.stringify(define);
    if (this.bundle === undefined || says !== this.says) {
      await this.bundle?.dispose();
      const options = { ...IN_MEMORY, entryPoints: filesOf(this.name), outdir: this.name, define };
      this.bundle = await context({ ...options, plugins: [elsewhere] });
      this.says = says;
    }
    const result = await this.bundle.rebuild();
    checkReact(result.metafile);
    return { ...named(result, says), inputs: filesIn(result.metafile) };
  }

  public async make(): Promise<Build> {
    linkFolder();
    const { files, outputs, late, inputs } = await this.rebuild();
    const theirs = await packages.now();
    const { name } = this;
    const addressOf = (kind: string): string => {
      const file = `${DOCUMENTS[name]}${kind === "js" ? "-page.ts" : ".css"}`;
      const its = Object.entries(outputs).find(([, { entryPoint }]) => entryPoint === file);
      return its?.[0] ?? "";
    };
    const bare = documentOf(name, (file) => addressOf(file.split(".").at(-1) ?? ""));
    const isDressed = name === "pages" || name === "boards";
    // These run the pages' own code, so they wait until somebody asks for one
    const pages = once(() => pagesIn(defined(true, BUILT)));
    const written = new Map<string, Promise<Written>>();
    const pageAt = ({ address }: Page): Promise<Written> => {
      const its = written.get(address) ?? pages().then((all) => all.written(address));
      written.set(address, its);
      return its;
    };
    return {
      ...{ files: new Map([...theirs.files, ...files]), late, name: nameFor(bare, theirs.name) },
      tries: () => (isDressed ? pages() : Promise.resolve()),
      html: async (page) => {
        const html = isDressed ? withLook(bare, (await pages()).INK_GROUNDS) : bare;
        if (page === undefined) return html;
        const css = files.get(addressOf("css")) ?? "";
        return pageHtml(await pageAt(page), { html, css, outputs, version: "", built: BUILT });
      },
      sheet: async (page, file) => new Map(sheetsOf(await pageAt(page))).get(file),
      inputs: { own: inputs, packages: theirs.inputs },
    };
  }
}
export type { Build, Page };
