// The HTML of each page: what somebody sees there before any script, in the place of the "Connecting…" of
// pages.html, and which files the page needs, so a browser asks for all of them at once.
import { createHash } from "node:crypto";
import type { Metafile } from "esbuild";
import { EACH_LOOK, LOOKS, type LookName } from "../src/looks/names.ts";
import { FILES } from "../src/ours.ts";
import type { Written } from "../src/pages/written.ts";
import { NAMED, itsFiles } from "./looks.ts";
import { run } from "./run.ts";

/** The scripts that a build has made, by their addresses. */
export type Outputs = Readonly<
  Record<string, Pick<Metafile["outputs"][string], "entryPoint" | "imports" | "inputs">>
>;
/** What a build has made for all pages. */
interface Made {
  /** The HTML of an address that no page has. That of each page is made of it. */
  readonly html: string;
  readonly css: string;
  readonly outputs: Outputs;
  /** Which build it is, as in the code. */
  readonly built: string;
}

type Pages = typeof import("../src/pages/written.ts");
const arePages = (one: unknown): one is Pages =>
  typeof one === "object" && one !== null && "written" in one;
/** Runs the pages' own code in Node. `define` is what the build writes into it. */
export async function pagesIn(define: Readonly<Record<string, string>>): Promise<Pages> {
  const pages = await run("src/pages/written.ts", define);
  if (!arePages(pages)) throw new Error("src/pages/written.ts has nothing written");
  return pages;
}

/** The script that all pages have. */
export const ROOT = "src/pages/pages-page.ts";
/** The scripts that a page can't run without, by their addresses: all that these files of the code import. */
export function scriptsFor(sources: readonly string[], outputs: Outputs): readonly string[] {
  const all = new Set<string>();
  const add = (address: string): void => {
    if (all.has(address)) return;
    all.add(address);
    for (const { kind, path, external } of outputs[address]?.imports ?? []) {
      if (kind === "import-statement" && external !== true) add(path);
    }
  };
  for (const [address, { entryPoint }] of Object.entries(outputs)) {
    if (entryPoint !== undefined && sources.includes(entryPoint)) add(address);
  }
  return [...all];
}
/**
 * What no page may load, and what to do about that. A folder of quickdraw-ui is in `src` when it's from a commit on GitHub,
 * or linked.
 */
const REFUSED: readonly (readonly [is: (input: string) => boolean, says: string])[] = [
  // Nobody loads a look that they don't wear, nor what only that one needs
  [
    (input) =>
      /\/quickdraw-ui\/(?:dist|src)\/(?:solid|flesh)\//u.test(input) ||
      EACH_LOOK.some((name) => input === `src/looks/${name}.ts`),
    "Only src/looks/kept.ts imports a look, by import()",
  ],
  // Here each drawing is data (drawings.ts). But esbuild would give the words to every page as soon as one of them asks for
  // the file that hands them on
  [
    (input) => /\/quickdraw-ui\/(?:dist|src)\/draw\/(?:draw|words)\.[jt]s$/u.test(input),
    "Only a drawing imports /draw, and whatever fills one takes /draw/fill",
  ],
];
function checkInputs(inputs: readonly string[]): void {
  for (const [is, says] of REFUSED) {
    const one = inputs.find(is);
    if (one !== undefined) throw new Error(`All pages would load ${one}. ${says}`);
  }
}

/**
 * What the build can't know about the page that is there: which look is on, how many chats will stand in the
 * menu, if any (src/pages/awaited.ts), and how far somebody had scrolled who comes back now, which quickdraw-ui
 * keeps in the browser's history. The bar of the home page only has the way to the chats. This stands right behind
 * the page for a phone, which one sees before the rest of the HTML has come.
 */
const HERE_NOW = `<script>
      function hereNow() {
        ${NAMED}
        let awaited;
        try {
          awaited = /^[0-3]$/.exec(localStorage.getItem("quickdraw-awaited"))?.[0];
        } catch {}
        const link = document.querySelector('#page a[href="/chats"]:not(main *)');
        const chats = link?.closest("[aria-label=Menu]") ? link.parentElement.parentElement : link;
        if (chats) {
          chats.hidden = awaited === undefined;
          const places = [...chats.querySelectorAll("[role=listitem]")];
          for (const place of places.slice(awaited)) place.remove();
        }
        let by = 0;
        try {
          const { views } = history.state["quickdraw-page"].at;
          by = views.find(({ box }) => box[0].endsWith("Main"))?.by ?? 0;
        } catch {}
        const view = document.querySelector("#page main > .v");
        if (view) {
          view.scrollTop = by;
          // So far it goes: a list whose rows haven't come is at its beginning. Whoever is elsewhere when the
          // page's own script comes has scrolled since, and quickdraw-ui leaves them there
          view.dataset.scrolled = view.scrollTop;
        }
      }
      hereNow();
      document.currentScript.remove();
    </script>`;
/**
 * Takes what is right for this window, if that's wider than a phone. And it keeps the button that somebody has pressed
 * last before the page's own script comes, so that it happens then (written-here.ts), and the field in which they have
 * pressed Enter, if that does something there. No new line begins. A mark in the page wouldn't last: quickdraw-ui takes
 * away each attribute that isn't its own.
 */
const LAST = `<script>
      {
        const page = document.querySelector("#page");
        const wider = [...page.querySelectorAll("noscript")];
        const right = wider.filter((one) => matchMedia(one.dataset.in).matches);
        for (const one of wider) one.remove();
        if (right.length > 0) page.innerHTML = right.map((one) => one.textContent).join("");
        // Whatever asks how large something is comes after this, or colors would glide to where they belong
        const isOther = document.documentElement.dataset.first !== "";
        for (const sheet of document.querySelectorAll("style[data-in]")) {
          const isIts = matchMedia(sheet.dataset.in).matches && !(isOther && "usual" in sheet.dataset);
          if (!isIts) sheet.remove();
          else sheet.media = "all";
        }
        document.querySelector("#windows").remove();
        if (right.length > 0) hereNow();
        page.addEventListener("click", ({ target }) => {
          page.pressed = target.closest("[data-in] button") ?? page.pressed;
        });
        page.addEventListener("keydown", (event) => {
          const { key, keyCode, target, isComposing, shiftKey, altKey, ctrlKey, metaKey } = event;
          // That one may only end a word that somebody is composing
          const isForWord = isComposing || keyCode === 229;
          if (key !== "Enter" || isForWord || shiftKey || altKey || ctrlKey || metaKey) return;
          if (!target.matches("[data-in] [enterkeyhint]")) return;
          event.preventDefault();
          page.entered = target.value.trim() === "" ? undefined : target;
        });
      }
    </script>`;

/** So the names of a page's style sheets begin. A browser keeps them for a year, so that says what is in all of them. */
function stemOf({ file, others }: Written): string {
  const is = createHash("sha256").update(JSON.stringify(others)).digest("hex").slice(0, 8);
  return `chunks/${file}-${is}`;
}
export function pageHtml(page: Written, { html, css, outputs, built }: Made): string {
  const sources = [ROOT, `src/pages/${page.file}-screen.ts`];
  const scripts = scriptsFor(sources, outputs);
  const inputs = scripts.flatMap((address) => Object.keys(outputs[address]?.inputs ?? {}));
  checkInputs(inputs);
  const ofLook = (look: LookName): string[] => [
    ...scriptsFor([`src/looks/${look}.ts`], outputs)
      .filter((address) => !scripts.includes(address))
      .map((address) => address.slice(FILES.length + 1)),
    ...Object.values(LOOKS[look].letters ?? {}),
  ];
  const looks = Object.fromEntries(EACH_LOOK.map((look) => [look, ofLook(look)]));
  // A browser asks for each file as soon as it reads its name, and on a phone, an answer takes long. So these are the
  // first lines. What draws the page comes later, and isn't among them. On a slow phone, the first press would work 0.1
  // seconds later with it, wherever a web server doesn't send first what is urgent
  const [, root = ""] = /<script type="module" src="([^"]+)"/u.exec(html) ?? [];
  const others = scripts.filter((address) => outputs[address]?.entryPoint !== ROOT);
  const asks = [root, ...others].map((address) => `<link rel="modulepreload" href="${address}" />`);
  // One sees these at once, such as the logo
  const pictures = new Set(page.body.match(/(?<=<img[^>]* src=")[^"]+/g));
  const first = 'rel="preload" as="image" crossorigin="anonymous" fetchpriority="high"';
  const head = [
    ...[...pictures].map((src) => `<link ${first} href="${src}" />`),
    ...[page.head, itsFiles(page.windows, looks, stemOf(page))],
  ].join("\n    ");
  const body = [page.body, HERE_NOW, page.wider].join("");
  const parts: readonly (readonly [RegExp, string])[] = [
    [/(?<=<meta charset="utf-8" \/>)/, `\n    ${asks.join("\n    ")}`],
    [/<title>.*<\/title>/, `<title>${page.title}</title>`],
    [/<meta name="robots"[^>]*>/, page.about.join("\n    ")],
    // One question less before one sees something
    [/<link rel="stylesheet"[^>]*>/, `<style>${css}</style>`],
    [/(?=\n *<\/head>)/, `\n    ${head}`],
    [
      /<div id="page">.*<\/div>/,
      `<div id="page" data-file="${page.file}" data-built=${JSON.stringify(built)}>${body}</div>\n    ${LAST}`,
    ],
  ];
  let own = html;
  for (const [place, words] of parts) {
    if (!place.test(own)) throw new Error(`pages.html has no place for ${words.slice(0, 40)}`);
    own = own.replace(place, () => words);
  }
  return own;
}
/** The style sheets for whoever has chosen something, for each window, by the names of their files. */
export const sheetsOf = (page: Written): (readonly [file: string, rules: string])[] =>
  Object.entries(page.others).flatMap(([name, sheets]) =>
    sheets.map((rules, k) => [`${stemOf(page)}.${name}.${String(k)}.css`, rules] as const),
  );
