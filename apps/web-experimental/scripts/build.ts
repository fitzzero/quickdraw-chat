// Makes the experimental app: plain files in the standard app's public folder,
// which serves them at /experimental. `--watch` makes them again after every
// change, for `bun run dev`.
import { existsSync, globSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { type BuildOptions, type Plugin, build, context } from "esbuild";
import messages from "../../web/src/messages/en.json" with { type: "json" };
import { writePages } from "./written.ts";

const watching = process.argv.includes("--watch");
const root = resolve("../..");
const out = "../web/public/experimental";
const ui = "node_modules/@fitzzero/quickdraw-ui";

/** A setting from the environment. An empty one (a Docker build argument left out) counts as none. */
function setting(name: string): string | undefined {
  const value = process.env[name];
  return value === "" ? undefined : value;
}
const standard = setting("CLIENT_URL") ?? "http://localhost:3000";
const api = setting("NEXT_PUBLIC_API_URL") ?? "http://localhost:4000";
const folder = setting("QUICKDRAW_UI");
/** The addresses of the standard app's pages, such as `/chats/[chatId]`. */
const addresses = globSync("**/page.tsx", { cwd: "../web/src/app" }).map((file) =>
  `/${dirname(file)}`.replace(/^\/\.$/, "/"),
);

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
 * The way back to this app, for the lab: its pages are quickdraw-ui's own and
 * know no app. In a page's header it looks like the lab's buttons (`switch`).
 * One page holds two others, and theirs leads out of all of them.
 */
const wayBack = `<a class="switch icon" href="/experimental" target="_top" aria-label="Back to the app"
  style="display: grid; place-items: center; width: 44px; height: 44px; color: inherit"><span
  ><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentcolor"
  stroke-width="1.8" stroke-linejoin="round"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" /></svg
  ></span></a>`;

function withWayBack(html: string): string {
  if (html.includes("<header>")) return html.replace("<header>", `$&${wayBack}`);
  const at = (style: string): string =>
    // The smallest of these pages leave out the tag of their body
    html.replace(/<body>|(?=<div)/, `$&<nav id="back" style="${style}">${wayBack}</nav>`);
  // The page of the looks stands in a column with its switch, so there it's one more line. A look can
  // be dark by day, and what lies between a dialog and the page goes on over this line
  if (html.includes('<nav id="looks"')) {
    const style = `#back a { mix-blend-mode: difference }
      body:has(#app dialog[open]) #back { background: var(--shade) }`;
    return at("padding: 0 4px; color: #fff").replace("</style>", `${style}$&`);
  }
  const sign =
    "position: fixed; z-index: 9; border: 1px solid; background: canvas; color: canvastext";
  // On a board, the upper left corner is the app's
  if (html.includes('<div id="board"')) {
    const edge = "clamp(8px, 1vw, 14px)";
    return at(`${sign}; top: ${edge}; left: ${edge}; border-radius: 14px`);
  }
  // Any other page that fills the screen has its title there, so it's a tab at the edge
  return at(
    `${sign}; top: calc(50% - 23px); left: 0; border-left: 0; border-radius: 0 12px 12px 0; opacity: 0.8`,
  );
}

/**
 * During a deploy the web server is away for a moment, and just before that it doesn't know the new
 * files yet. A page that comes then lacks a script, so nothing on it would ever run. It stays as it
 * is until the server answers, and then it loads again. A reload any sooner would put an error page
 * in its place, for good. The browser may have kept a wrong answer for a file, so the page first
 * asks for all of them again, past the browser's cache.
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
          return answer.ok;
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
 * A page asks for its script and style as they are now: `app.js?v=<time>`. The
 * files keep their names, and a CDN may let a browser hold on to one for minutes
 * after a deploy, whatever its header says. What several scripts share is in
 * `chunks`, where a file with something else in it has another name.
 */
const pages: Plugin = {
  name: "pages",
  setup(bundle) {
    bundle.onLoad({ filter: /\.html$/ }, ({ path }) => {
      const html = readFileSync(path, "utf8").replace(/\.(?:css|js)(?=")/g, `$&?v=${Date.now()}`);
      const isOurs = dirname(path) === resolve(".");
      return { contents: isOurs ? untilItsWhole(html) : withWayBack(html), loader: "copy" };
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
        ? `Standard app: ${standard}  Experimental app: ${standard}/experimental`
        : `Experimental app: made for the API at ${api}`;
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
/** What the build writes into the code. */
const define = {
  API_URL: JSON.stringify(api),
  WATCHING: String(watching),
  // The HTML of a page says it as well
  BUILT: JSON.stringify(Date.now().toString(36)),
  ADDRESSES: JSON.stringify(addresses),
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
    // the lab: quickdraw-ui's own demo pages, as they are
    ...globSync("demo/**/{index.html,main.ts}", { cwd: ui }).map((file) => ({
      in: `${ui}/${file}`,
      out: file.replace(/^demo/, "lab").replace(/\.\w+$/, ""),
    })),
  ],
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

rmSync(out, { recursive: true, force: true });
if (watching) {
  await (await context(options)).watch();
} else {
  await build(options);
}
