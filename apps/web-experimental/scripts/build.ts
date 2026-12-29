// Makes the app that quickdraw-ui draws: plain files in a folder of the standard app's
// `public`, whose web server sends them (src/ours.ts). `--watch` makes them again after
// every change, for `bun run dev`.
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { relative, resolve } from "node:path";
import { type BuildOptions, type Plugin, build, context } from "esbuild";
import messages from "../../web/src/messages/en.json" with { type: "json" };
import { LOOKS } from "../src/looks/names.ts";
import { DOCUMENTS, FILES, PAGES } from "../src/ours.ts";
import { STANDARD } from "./standard.ts";
import { writePages } from "./written.ts";

const watching = process.argv.includes("--watch");
const root = resolve("../..");
const out = `../web/public${FILES}`;
const ui = "node_modules/@fitzzero/quickdraw-ui";

/** A setting from the environment. An empty one (a Docker build argument left out) counts as none. */
function setting(name: string): string | undefined {
  const value = process.env[name];
  return value === "" ? undefined : value;
}
const standard = setting("CLIENT_URL") ?? "http://localhost:3000";
const api = setting("NEXT_PUBLIC_API_URL") ?? "http://localhost:4000";
const pushKey = setting("NEXT_PUBLIC_VAPID_PUBLIC_KEY") ?? "";
const folder = setting("QUICKDRAW_UI");

/**
 * `bun install` puts the pinned commit of quickdraw-ui into node_modules.
 * `bun run dev` links the folder in QUICKDRAW_UI there instead, before every
 * build, since any later install puts the commit back.
 */
function linkFolder(): void {
  if (!watching || folder === undefined) return;
  const wanted = resolve(root, folder);
  if (!existsSync(`${wanted}/package.json`)) throw new Error(`QUICKDRAW_UI: nothing in ${wanted}`);
  if (realpathSync(ui) === wanted) return;
  rmSync(ui, { recursive: true });
  symlinkSync(wanted, ui);
}

/** Which quickdraw-ui is really there: the linked folder, or the pinned commit. */
function whichUi(): { readonly linked: boolean; readonly name: string } {
  const path = realpathSync(ui);
  if (relative(root, path).startsWith("..")) return { linked: true, name: `from disk, ${path}` };
  // bun names the package's folder after its address
  const commit = /archive\+(\w{7})/.exec(path)?.[1] ?? "from package.json";
  return { linked: false, name: `the pinned commit ${commit}` };
}

/**
 * During a deploy the web server is away for a moment, and just before that it doesn't know the new
 * files yet. A page that comes then lacks a script, so nothing on it would ever run. It stays as it
 * is until the server answers, and then it loads again. A reload any sooner would put an error page
 * in its place, for good. A 404 is an answer, too: the page can be the one for an address that no page has.
 * The browser may have kept a wrong answer for a file, so the page first asks for all of them again, past
 * the browser's cache.
 */
const comeAgain = `<script>
      let isWaiting = false;
      async function comeAgain() {
        if (isWaiting) return;
        isWaiting = true;
        const get = async (address) => {
          const signal = AbortSignal.timeout(8000);
          const answer = await fetch(address, { cache: "reload", signal });
          await answer.blob();
          return answer.ok || answer.status === 404;
        };
        let isBack = false;
        while (!isBack) {
          await new Promise((go) => setTimeout(go, 2000));
          isBack = await get(location.href).catch(() => false);
        }
        const files = performance.getEntriesByType("resource").map(({ name }) => name);
        const ours = files.filter((name) => name.startsWith(location.origin));
        await Promise.allSettled(ours.map(get));
        location.reload();
      }
    </script>`;

const untilItsWhole = (html: string): string =>
  html
    .replace("<title>", `${comeAgain}\n    $&`)
    .replace(/<script type="module"|<link rel="stylesheet"/g, `$& onerror="comeAgain()"`);

/**
 * Which build of the web server these files belong to. `bun run dev` has none, and neither has whoever
 * runs this script before the first one.
 */
function serversBuild(): string {
  const file = `../web/${setting("NEXT_DIST_DIR") ?? ".next"}/BUILD_ID`;
  return !watching && existsSync(file) ? `${readFileSync(file, "utf8")}.` : "";
}
/**
 * A page asks for its script and style as they are now: `app.js?v=<build>.<time>`. The
 * files keep their names, and a CDN may let a browser hold on to one for minutes
 * after a deploy, whatever its header says. The web server lets a browser keep those of
 * its own build for a year (its next.config.mjs), and the time makes another address of
 * whatever is bundled once more for the same one. What several scripts share is in
 * `chunks`, where a file with something else in it has another name.
 */
const pages: Plugin = {
  name: "pages",
  setup(bundle) {
    bundle.onLoad({ filter: /\.html$/ }, ({ path }) => {
      const html = readFileSync(path, "utf8")
        // Nobody who gets the page reads what stands there about it
        .replace(/\n *<!--.*?-->/gsu, "")
        .replace(/\.(?:css|js)(?=")/g, `$&?v=${serversBuild()}${Date.now()}`);
      return { contents: untilItsWhole(html), loader: "copy" };
    });
  },
};

/** zod has its messages in some fifty languages, a quarter of what a page downloads, and no page shows them. */
const oneLanguage: Plugin = {
  name: "one language",
  setup(bundle) {
    bundle.onLoad({ filter: /zod\/v4\/locales\/[\w-]+\.js$/ }, ({ path }) =>
      /\/(?:en|index)\.js$/.test(path) ? undefined : { contents: "export default undefined" },
    );
  },
};

const check: Plugin = {
  name: "check",
  setup(bundle) {
    bundle.onStart(linkFolder);
    bundle.onEnd(async ({ errors, metafile }) => {
      if (errors.length > 0 || metafile === undefined) return {};
      const files = Object.keys(metafile.inputs);
      if (files.some((file) => file.includes("node_modules/react/"))) {
        const text = "React got in. Import from @fitzzero/quickdraw-core/client/core, not /client.";
        return { errors: [{ text }] };
      }
      await writePages({ out, define, metafile });
      const where = watching
        ? `The quickdraw-ui app, and one press from there the standard one: ${standard}`
        : `The quickdraw-ui app: made for the API at ${api}`;
      console.log(`${where}  quickdraw-ui: ${whichUi().name}`);
      return {};
    });
  },
};

linkFolder();
if (!watching && whichUi().linked) {
  throw new Error(
    "A build takes the pinned quickdraw-ui, but it's linked here: `bun install` first.",
  );
}
/** The letters that looks bring along. A browser never asks again for what is in `chunks`, so their names have to be right. */
function lettersOfLooks(): { readonly in: string; readonly out: string }[] {
  const all = Object.values(LOOKS).flatMap(({ letters = {} }) => Object.values(letters));
  return all.map((file) => {
    const source = file.replace("chunks/", "src/looks/");
    const is = createHash("sha256").update(readFileSync(source)).digest("hex").slice(0, 8);
    if (!file.endsWith(`-${is}.woff2`)) {
      throw new Error(`There are other letters in ${source}. Its name has to end with ${is}`);
    }
    return { in: source, out: file.replace(".woff2", "") };
  });
}
/** What the build writes into the code. */
const define = {
  API_URL: JSON.stringify(api),
  PUSH_KEY: JSON.stringify(pushKey),
  WATCHING: String(watching),
  // The HTML of a page says it as well
  BUILT: JSON.stringify(Date.now().toString(36)),
  ADDRESSES: JSON.stringify(STANDARD),
  // Only the home page needs these. What pages import ends up in a file that all of them load
  LANDING: JSON.stringify(JSON.stringify(messages.Landing)),
};
const options: BuildOptions = {
  entryPoints: [
    // each page with its own script, so none brings along what only another one needs
    { in: "boards.html", out: "boards" },
    { in: "src/board/boards.css", out: "boards" },
    { in: "src/board/boards-page.ts", out: "boards" },
    { in: "pages.html", out: "pages" },
    { in: "src/pages/pages.css", out: "pages" },
    { in: "src/pages/pages-page.ts", out: "pages" },
    { in: "board.html", out: "board" },
    { in: "src/board/board.css", out: "board" },
    { in: "src/board/board-page.ts", out: "board" },
    { in: "lab.html", out: "lab" },
    { in: "src/lab/lab.css", out: "lab" },
    { in: "src/lab/lab-page.ts", out: "lab" },
    // For the standard app's router, which asks for a page that isn't its own (its next.config.mjs)
    { in: "elsewhere.txt", out: "elsewhere" },
    ...lettersOfLooks(),
  ],
  loader: { ".txt": "copy", ".woff2": "copy" },
  outdir: out,
  bundle: true,
  splitting: true,
  chunkNames: "chunks/[hash]",
  minify: !watching,
  sourcemap: watching,
  metafile: true,
  format: "esm",
  target: "es2022",
  define,
  logLevel: "warning",
  plugins: [pages, oneLanguage, check],
};

/**
 * Next.js says that it's ready a few seconds before the first build of `bun run dev` is, and whoever goes
 * there at once would find "Not Found". So until then each page is one that looks again by itself.
 */
function comeSoon(): void {
  const html = `<!doctype html>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<title>One moment…</title>
<p>One moment… This page comes by itself, as soon as the terminal says that the app is there.</p>
<script>setTimeout(() => location.reload(), 500)</script>
`;
  mkdirSync(out, { recursive: true });
  for (const page of ["pages", ...Object.values({ ...PAGES, ...DOCUMENTS })]) {
    writeFileSync(`${out}/${page}.html`, html);
  }
}

rmSync(out, { recursive: true, force: true });
// Whoever has built this before has its files there, too, and nothing asks for them any more
rmSync("../web/public/experimental", { recursive: true, force: true });
if (watching) {
  comeSoon();
  await (await context(options)).watch();
} else {
  await build(options);
}
