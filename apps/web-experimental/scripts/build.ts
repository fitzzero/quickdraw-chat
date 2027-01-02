// Makes the app that quickdraw-ui draws: plain files in a folder of the standard app's `public`, whose web server
// sends them (src/ours.ts). With `--alone`, a folder of their own gets all that a server needs for this app, without the
// standard one (alone.ts). While one develops, dev.ts makes each of them when somebody asks for it.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { build, transformSync } from "esbuild";
import { FILES } from "../src/ours.ts";
import { DIST, fileFor, finish } from "./alone.ts";
import {
  COPIED,
  DOCUMENTS,
  type DocumentName,
  EACH_DOCUMENT,
  OPTIONS,
  addressIn,
  api,
  checkReact,
  defined,
  documentOf,
  filesOf,
  sent,
  whichUi,
} from "./parts.ts";
import { withLook } from "./looks.ts";
import { BEFORE, PUBLIC } from "./standard.ts";
import { together } from "./together.ts";
import { type Outputs, pageHtml, pagesIn, sheetsOf } from "./written.ts";

const isAlone = process.argv.includes("--alone");
// esbuild writes down what it has made by a path from here, and `addressOf` looks for this in it
const home = isAlone ? DIST : relative("", PUBLIC);
const out = `${home}${FILES}`;
if (whichUi().linked) {
  throw new Error(
    "A build takes the quickdraw-ui that package.json names, but a folder is linked here: `bun install` first.",
  );
}

const built = Date.now().toString(36);
const define = defined(false, built);

rmSync(isAlone ? home : out, { recursive: true, force: true });
// Whoever has built this before has its files there, too, and nothing asks for them any more
rmSync(BEFORE, { recursive: true, force: true });
const entryPoints = EACH_DOCUMENT.flatMap(filesOf);
// The name of each file says what is in it. So a browser keeps all of `chunks` for a year, whatever server sends it
const names = { entryNames: "chunks/[name]-[hash]", chunkNames: "chunks/[hash]" };
const files = { entryPoints, outdir: out, ...names };
const { metafile } = await build(
  await together({ ...OPTIONS, ...files, ...{ minify: true, define } }),
);
checkReact(metafile);

const addressOf = (path: string): string => path.replace(out, FILES);
const outputs: Outputs = Object.fromEntries(
  Object.entries(metafile.outputs).map(([path, { imports, ...output }]) => [
    addressOf(path),
    { ...output, imports: imports.map((one) => ({ ...one, path: addressOf(one.path) })) },
  ]),
);
/** `file` begins with a slash, as its address does. */
const write = (file: string, text: string): void => {
  mkdirSync(dirname(home + file), { recursive: true });
  writeFileSync(home + file, text);
};
/** Nobody who gets a page reads the code in there, so it goes without its spaces and its remarks. */
const small = (html: string): string =>
  html.replaceAll(/(?<=<script>).+?(?=<\/script>)/gsu, (code) =>
    transformSync(code, { minify: true, target: OPTIONS.target }).code.trimEnd(),
  );
const writePage = (name: string, html: string): void => {
  write(isAlone ? fileFor(name) : `${FILES}/${name}.html`, sent(small(html)));
};
const html = (name: DocumentName): string => documentOf(name, outputs);
const pages = await pagesIn(define);
const documents = {
  ...{ board: html("board"), lab: html("lab") },
  pages: withLook(html("pages"), pages.INK_GROUNDS),
  boards: withLook(html("boards"), pages.INK_GROUNDS),
} satisfies Record<keyof typeof DOCUMENTS, string>;
for (const [name, text] of Object.entries(documents)) writePage(name, text);
for (const [to, from] of COPIED) copyFileSync(from, `${out}/${to}`);
const css = readFileSync(addressIn(outputs, "pages", "css").replace(FILES, out), "utf8");
const made = { html: documents.pages, css, outputs, built };
for (const page of await Promise.all(pages.EACH_PAGE.map(pages.written))) {
  writePage(page.file, pageHtml(page, made));
  for (const [file, rules] of sheetsOf(page)) write(`${FILES}/${file}`, rules);
}
if (isAlone) finish();
console.log(`The quickdraw-ui app: made for the API at ${api}  quickdraw-ui: ${whichUi().name}`);
// The pages have run in here, and one of them would still wait for its server
process.exit();
