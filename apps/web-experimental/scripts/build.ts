// Makes the app that quickdraw-ui draws: plain files in a folder of the standard app's `public`, whose web server
// sends them (src/ours.ts). While one develops, dev.ts makes each of them when somebody asks for it.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { forPages } from "@fitzzero/quickdraw-core/bundler";
import { build, transformSync } from "esbuild";
import { FILES } from "../src/ours.ts";
import {
  COPIED,
  DOCUMENTS,
  type DocumentName,
  EACH_DOCUMENT,
  OPTIONS,
  api,
  checkReact,
  defined,
  documentOf,
  filesOf,
  sent,
  setting,
  whichUi,
} from "./parts.ts";
import { withLook } from "./looks.ts";
import { BEFORE, OUT, buildIn } from "./standard.ts";
import { tablesApart } from "./tables.ts";
import { type Outputs, pageHtml, pagesIn, sheetsOf } from "./written.ts";

// esbuild writes down what it has made by a path from here, and `addressOf` looks for this in it
const out = relative("", OUT);
if (whichUi().linked) {
  throw new Error(
    "A build takes the quickdraw-ui that package.json names, but a folder is linked here: `bun install` first.",
  );
}

// Whoever runs this before the web server's first build has no number of it
const server = buildIn(setting("NEXT_DIST_DIR"));
/**
 * A page asks for its script and style as they are now: `app.js?v=<build>.<time>`. The
 * files keep their names, and a CDN may let a browser hold on to one for minutes
 * after a deploy, whatever its header says. The web server lets a browser keep those of
 * its own build for a year (its next.config.mjs), and the time makes another address of
 * whatever is bundled once more for the same one. What several scripts share is in
 * `chunks`, where a file with something else in it has another name.
 */
const version = `v=${server === undefined ? "" : `${server}.`}${String(Date.now())}`;
const built = Date.now().toString(36);
const define = defined(false, built);

rmSync(out, { recursive: true, force: true });
// Whoever has built this before has its files there, too, and nothing asks for them any more
rmSync(BEFORE, { recursive: true, force: true });
const { metafile } = await build({
  ...OPTIONS,
  ...{ entryPoints: EACH_DOCUMENT.flatMap(filesOf), outdir: out, chunkNames: "chunks/[hash]" },
  // Each page loads only the functions of quickdraw-core that it uses
  ...{ minify: true, define, plugins: [forPages.esbuild(), ...tablesApart] },
});
checkReact(metafile);

const addressOf = (path: string): string => path.replace(out, FILES);
const outputs: Outputs = Object.fromEntries(
  Object.entries(metafile.outputs).map(([path, { imports, ...output }]) => [
    addressOf(path),
    { ...output, imports: imports.map((one) => ({ ...one, path: addressOf(one.path) })) },
  ]),
);
const write = (file: string, text: string): void => {
  writeFileSync(`${out}/${file}`, text);
};
/** Nobody who gets a page reads the code in there, so it goes without its spaces and its remarks. */
const small = (html: string): string =>
  html.replaceAll(/(?<=<script>).+?(?=<\/script>)/gsu, (code) =>
    transformSync(code, { minify: true, target: OPTIONS.target }).code.trimEnd(),
  );
const writePage = (name: string, html: string): void => {
  write(`${name}.html`, sent(small(html)));
};
const html = (name: DocumentName): string =>
  documentOf(name, (file) => `${FILES}/${file}?${version}`);
const pages = await pagesIn(define);
const documents = {
  ...{ board: html("board"), lab: html("lab") },
  pages: withLook(html("pages"), pages.INK_GROUNDS),
  boards: withLook(html("boards"), pages.INK_GROUNDS),
} satisfies Record<keyof typeof DOCUMENTS, string>;
for (const [name, text] of Object.entries(documents)) writePage(name, text);
for (const [to, from] of COPIED) {
  if (to.endsWith(".html")) writePage(to.slice(0, -".html".length), readFileSync(from, "utf8"));
  else copyFileSync(from, `${out}/${to}`);
}
const made = {
  ...{ html: documents.pages, css: readFileSync(`${out}/pages.css`, "utf8") },
  ...{ outputs, version, built },
};
mkdirSync(`${out}/first`);
for (const page of await Promise.all(pages.EACH_PAGE.map(pages.written))) {
  writePage(page.file, pageHtml(page, made));
  for (const [file, rules] of sheetsOf(page)) write(file, rules);
}
console.log(`The quickdraw-ui app: made for the API at ${api}  quickdraw-ui: ${whichUi().name}`);
// The pages have run in here, and one of them would still wait for its server
process.exit();
