// What a finished build (build.ts) and `bun run dev` (dev.ts) have in common: which files this app has, what is
// written into its code, and the HTML of each document.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { BuildOptions, Metafile, Plugin } from "esbuild";
import { LOOKS } from "../src/looks/names.ts";
import { FILES } from "../src/ours.ts";
import { withPolicy } from "./policy.ts";
import { STANDARD } from "./standard.ts";

/** A setting from the environment. An empty one (a Docker build argument left out) counts as none. */
export function setting(name: string): string | undefined {
  const value = process.env[name];
  return value === "" ? undefined : value;
}
export const api = setting("NEXT_PUBLIC_API_URL") ?? "http://localhost:4000";
export const root = resolve("../..");
export const ui = "node_modules/@fitzzero/quickdraw-ui";

/** Which quickdraw-ui is really there: a folder that is linked (dev.ts), or the one that package.json names. */
export function whichUi(): { readonly linked: boolean; readonly name: string } {
  const path = realpathSync(ui);
  if (relative(root, path).startsWith("..")) return { linked: true, name: `from disk, ${path}` };
  // bun names the package's folder after its version, or after the address of a commit (update-ui.ts)
  const [, commit, version = "as in package.json"] =
    /quickdraw-ui@(?:.+archive\+(\w{7})|(\d[^+/]*))/u.exec(path) ?? [];
  return { linked: false, name: commit === undefined ? version : `commit ${commit}` };
}

/**
 * What the home page says. Only that one needs it, and what pages import ends up in a file that all of them load.
 */
function landing(): string {
  const words: unknown = JSON.parse(readFileSync("../web/src/messages/en.json", "utf8"));
  const isIt = typeof words === "object" && words !== null && "Landing" in words;
  return JSON.stringify(isIt ? words.Landing : {});
}
/** What is written into the code. `built` stands in the HTML of a page, too. */
export const defined = (isWatching: boolean, built: string): Readonly<Record<string, string>> => ({
  API_URL: JSON.stringify(api),
  PUSH_KEY: JSON.stringify(setting("NEXT_PUBLIC_VAPID_PUBLIC_KEY") ?? ""),
  WATCHING: String(isWatching),
  BUILT: JSON.stringify(built),
  ADDRESSES: JSON.stringify(STANDARD),
  LANDING: JSON.stringify(landing()),
});

/** zod has its messages in some fifty languages, a quarter of what a page downloads, and no page shows them. */
export const oneLanguage: Plugin = {
  name: "one language",
  setup(bundle) {
    bundle.onLoad({ filter: /zod\/v4\/locales\/[\w-]+\.js$/ }, ({ path }) =>
      /\/(?:en|index)\.js$/.test(path) ? undefined : { contents: "export default undefined" },
    );
  },
};
export const OPTIONS = {
  bundle: true,
  splitting: true,
  format: "esm",
  target: "es2022",
  metafile: true,
  logLevel: "warning",
} as const satisfies BuildOptions;

/** Each document has its own script and style, so none brings along what only another one needs. */
export const DOCUMENTS = {
  boards: "src/board/boards",
  pages: "src/pages/pages",
  board: "src/board/board",
  lab: "src/lab/lab",
} as const;
export type DocumentName = keyof typeof DOCUMENTS;
const isDocument = (name: string): name is DocumentName => Object.hasOwn(DOCUMENTS, name);
export const EACH_DOCUMENT: readonly DocumentName[] = Object.keys(DOCUMENTS).filter(isDocument);
export const filesOf = (name: DocumentName): { readonly in: string; readonly out: string }[] => [
  { in: `${DOCUMENTS[name]}.css`, out: name },
  { in: `${DOCUMENTS[name]}-page.ts`, out: name },
];

/** The files that go to a browser just as they are, by where they go. Only an HTML gets its policy, as all others do. */
export const COPIED: ReadonlyMap<string, string> = new Map([
  // For the standard app's router, which asks for a page that isn't its own (its next.config.mjs)
  ["elsewhere.txt", "elsewhere.txt"],
  // Where every sign-in comes back to
  ["callback.html", "callback.html"],
  ...lettersOfLooks(),
]);
/**
 * The letters that looks bring along. A browser keeps what is in `chunks` for a year, so their names have to be
 * right.
 */
function lettersOfLooks(): (readonly [to: string, from: string])[] {
  const all = Object.values(LOOKS).flatMap(({ letters = {} }) => Object.values(letters));
  return all.map((file) => {
    const from = file.replace("chunks/", "src/looks/");
    const is = createHash("sha256").update(readFileSync(from)).digest("hex").slice(0, 8);
    if (!file.endsWith(`-${is}.woff2`)) {
      throw new Error(`There are other letters in ${from}. Its name has to end with ${is}`);
    }
    return [file, from];
  });
}

/** This app has no React. quickdraw-core's `/client` entry brings it along. */
export function checkReact({ inputs }: Metafile): void {
  if (!Object.keys(inputs).some((file) => file.includes("node_modules/react/"))) return;
  throw new Error(
    "React got in. Import from @fitzzero/quickdraw-core/client/core, not from its /client.",
  );
}

/**
 * During a deploy the web server is away for a moment, and just before that it doesn't know the new
 * files yet. A page that comes then lacks a script, so nothing on it would ever run. It stays as it
 * is until the server answers, and then it loads again. A reload any sooner would put an error page
 * in its place, for good. A 404 is an answer, too: the page can be the one for an address that no page has.
 * The browser may have kept a wrong answer for a file, so the page first asks for all of them again, past
 * the browser's cache.
 *
 * The window hears of each file that hasn't come, before anybody else does. Only ours count, and only those that the
 * page can't do without. For something that somebody else has put into the HTML, it would load again for ever, because
 * the browser refuses that every time (policy.ts).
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
      addEventListener("error", ({ target }) => {
        const needed = 'script[src^="${FILES}/"], link[rel=stylesheet][href^="${FILES}/"]';
        if (target.matches?.(needed)) comeAgain();
      }, true);
    </script>`;
/** The HTML of a document. `at` says where its script and its style are now. */
export function documentOf(name: DocumentName, at: (file: string) => string): string {
  const files = new RegExp(`(?<=")${FILES}/(\\w+\\.(?:css|js))(?=")`, "gu");
  return (
    readFileSync(`${name}.html`, "utf8")
      // Nobody who gets the page reads what stands there about it
      .replaceAll(/\n *<!--.*?-->/gsu, "")
      .replaceAll(files, (_, file: string) => at(file))
      .replace("<title>", `${comeAgain}\n    $&`)
  );
}
/**
 * A page as it goes to a browser. Its policy names all code that stands in there, so nothing may change it after this.
 * It may talk to its API, and to these `others`.
 */
export const sent = (html: string, ...others: readonly string[]): string =>
  withPolicy(html, api, ...others);
