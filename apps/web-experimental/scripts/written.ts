// Writes the HTML of each page: what somebody sees there before any script, in the place of the
// "Connecting…" of pages.html, and which files the page needs, so a browser asks for all of them at once.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { type Metafile, build } from "esbuild";
import { EACH_LOOK, LOOKS, type LookName } from "../src/looks/names.ts";
import { FILES } from "../src/ours.ts";
import { NAMED, itsFiles, withLook } from "./looks.ts";

interface Made {
  /** Where the build has put its files, and their address. */
  readonly out: string;
  /** What it has written into the code. */
  readonly define: Readonly<Record<string, string>>;
  readonly metafile: Metafile;
}

type Pages = typeof import("../src/pages/written.ts");
const arePages = (one: unknown): one is Pages =>
  typeof one === "object" && one !== null && "written" in one;
/** Runs the pages' own code in Node. */
async function writtenPages({ define }: Pick<Made, "define">): Promise<Pages> {
  const file = "node_modules/.cache/written.mjs";
  await build({
    ...{ entryPoints: ["src/pages/written.ts"], outfile: file, bundle: true, format: "esm" },
    ...{ target: "es2022", define: { ...define }, logLevel: "warning" },
  });
  // Each time under another name, or Node would take the one that it knows already
  const address = `${pathToFileURL(file).href}?v=${String(Date.now())}`;
  const pages: unknown = await import(address);
  if (!arePages(pages)) throw new Error(`${file} has nothing written`);
  return pages;
}

/** The scripts that a page can't run without, by their addresses: all that these files of the code import. */
function scriptsFor(sources: readonly string[], { out, metafile }: Made): readonly string[] {
  const all = new Set<string>();
  const add = (path: string): void => {
    if (all.has(path)) return;
    all.add(path);
    for (const { kind, path: next } of metafile.outputs[path]?.imports ?? []) {
      if (kind === "import-statement") add(next);
    }
  };
  for (const [path, { entryPoint }] of Object.entries(metafile.outputs)) {
    if (entryPoint !== undefined && sources.includes(entryPoint)) add(path);
  }
  return [...all].map((path) => path.replace(out, FILES));
}
/** Nobody loads a look that they don't wear, nor what only that one needs. */
function checkLooks(scripts: readonly string[], { out, metafile }: Made): void {
  const outputs = scripts.map((path) => metafile.outputs[path.replace(FILES, out)]);
  const inputs = outputs.flatMap((output) => Object.keys(output?.inputs ?? {}));
  const look = inputs.find(
    (input) =>
      /\/quickdraw-ui\/src\/(?:solid|flesh)\//u.test(input) ||
      EACH_LOOK.some((name) => input === `src/looks/${name}.ts`),
  );
  if (look !== undefined) {
    throw new Error(
      `All pages would load ${look}. Only src/looks/kept.ts imports a look, by import()`,
    );
  }
}

/**
 * What the build can't know about the page that is there: which look is on, how many chats will stand in the
 * menu, if any (src/pages/awaited.ts), and how far somebody had scrolled who comes back now (src/places.ts).
 * This stands right behind the page for a phone, which one sees before the rest of the HTML has come.
 */
const HERE_NOW = `<script>
      function hereNow() {
        ${NAMED}
        let awaited;
        try {
          awaited = /^[0-3]$/.exec(localStorage.getItem("quickdraw-awaited"))?.[0];
        } catch {}
        const link = document.querySelector('#page [aria-label=Menu] a[href="/chats"]');
        const chats = link?.parentElement.parentElement;
        if (chats) {
          chats.hidden = awaited === undefined;
          const places = [...chats.querySelectorAll("[role=listitem]")];
          for (const place of places.slice(awaited)) place.remove();
        }
        let by = 0;
        try {
          const places = new Map(JSON.parse(sessionStorage.getItem("quickdraw-places")));
          const { views = [] } = places.get(history.state?.entry) ?? {};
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
 * Takes what is right for this window, if that's wider than a phone. And a button that somebody presses
 * before the page's own script has taken it over gets a mark, so that it happens then (stage.ts). So does a
 * field in which somebody presses Enter, if that does something there, and no new line begins.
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
          const button = target.closest("[data-in] button");
          if (!button) return;
          document.querySelector("[data-early]")?.removeAttribute("data-early");
          button.setAttribute("data-early", "");
        });
        page.addEventListener("keydown", (event) => {
          const { key, keyCode, target, isComposing, shiftKey, altKey, ctrlKey, metaKey } = event;
          // That one may only end a word that somebody is composing
          const isForWord = isComposing || keyCode === 229;
          if (key !== "Enter" || isForWord || shiftKey || altKey || ctrlKey || metaKey) return;
          if (!target.matches("[data-in] [enterkeyhint]")) return;
          event.preventDefault();
          target.toggleAttribute("data-entered", target.value.trim() !== "");
        });
      }
    </script>`;

/** Nobody who gets the page reads what stands in its scripts about them. */
const withoutWords = (script: string): string => script.replace(/\n *\/\/.*/g, "");

export async function writePages(made: Made): Promise<void> {
  const { out } = made;
  const read = (file: string): string => readFileSync(`${out}/${file}`, "utf8");
  const { written, INK_GROUNDS } = await writtenPages(made);
  for (const file of ["pages.html", "boards.html"]) {
    writeFileSync(`${out}/${file}`, withLook(read(file), INK_GROUNDS));
  }
  const [usual, css] = [read("pages.html"), read("pages.css")];
  const version = /pages\.js\?(v=[\d.]+)/.exec(usual)?.[1] ?? "";
  mkdirSync(`${out}/first`, { recursive: true });
  for (const page of await written()) {
    const screens = page.screens.map((name) => `src/pages/${name}-screen.ts`);
    const sources = ["src/pages/pages-page.ts", ...screens];
    const scripts = scriptsFor(sources, made).filter((path) => !path.endsWith("/pages.js"));
    checkLooks(scripts, made);
    const ofLook = (look: LookName): string[] => [
      ...scriptsFor([`src/looks/${look}.ts`], made)
        .filter((path) => !scripts.includes(path))
        .map((path) => path.slice(FILES.length + 1)),
      ...Object.values(LOOKS[look].letters ?? {}),
    ];
    const looks = Object.fromEntries(EACH_LOOK.map((look) => [look, ofLook(look)]));
    // One sees these at once, such as the logo, so they come before the scripts
    const pictures = new Set(page.body.match(/(?<=<img[^>]* src=")[^"]+/g));
    const first = 'rel="preload" as="image" crossorigin="anonymous" fetchpriority="high"';
    const head = [
      ...[...pictures].map((src) => `<link ${first} href="${src}" />`),
      ...scripts.map((path) => `<link rel="modulepreload" href="${path}" />`),
      ...[page.head, itsFiles(page, looks, version)],
    ].join("\n    ");
    const body = [page.body, withoutWords(HERE_NOW), page.wider].join("");
    const parts: readonly (readonly [RegExp, string])[] = [
      [/<title>.*<\/title>/, `<title>${page.title}</title>`],
      [/<meta name="robots"[^>]*>/, page.about.join("\n    ")],
      // One question less before one sees something
      [/<link rel="stylesheet"[^>]*pages\.css[^>]*>/, `<style>${css}</style>`],
      [/(?=\n *<\/head>)/, `\n    ${head}`],
      [
        /<div id="page">.*<\/div>/,
        `<div id="page" data-file="${page.file}" data-built=${made.define.BUILT ?? ""}>${body}</div>\n    ${withoutWords(LAST)}`,
      ],
    ];
    let html = usual;
    for (const [place, words] of parts) {
      if (!place.test(html)) throw new Error(`pages.html has no place for ${words.slice(0, 40)}`);
      html = html.replace(place, () => words);
    }
    writeFileSync(`${out}/${page.file}.html`, html);
    for (const [name, rules] of Object.entries(page.others)) {
      for (const [window, some] of rules.entries()) {
        writeFileSync(`${out}/first/${page.file}.${name}.${String(window)}.css`, some);
      }
    }
  }
}
