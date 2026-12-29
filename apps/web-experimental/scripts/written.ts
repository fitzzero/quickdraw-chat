// Writes the HTML of each page: what somebody sees there before any script, in the place of the
// "Connecting…" of pages.html, and which files the page needs, so a browser asks for all of them at once.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { type Metafile, build } from "esbuild";
import { FILES } from "../src/ours.ts";
import type { Written } from "../src/pages/written.ts";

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
async function writtenPages({ define }: Pick<Made, "define">): Promise<readonly Written[]> {
  const file = "node_modules/.cache/written.mjs";
  await build({
    ...{ entryPoints: ["src/pages/written.ts"], outfile: file, bundle: true, format: "esm" },
    ...{ target: "es2022", define: { ...define }, logLevel: "warning" },
  });
  // Each time under another name, or Node would take the one that it knows already
  const address = `${pathToFileURL(file).href}?v=${String(Date.now())}`;
  const pages: unknown = await import(address);
  if (!arePages(pages)) throw new Error(`${file} has nothing written`);
  return pages.written();
}

/**
 * The scripts that a page can't run without, by their addresses: all that these files of the code import.
 * Whoever stays with the bones loads nothing of what only the glass needs.
 */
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
  const inputs = [...all].flatMap((path) => Object.keys(metafile.outputs[path]?.inputs ?? {}));
  const depth = inputs.find((input) => input.includes("/quickdraw-ui/src/solid/"));
  if (depth !== undefined) {
    throw new Error(`All pages would load ${depth}. Only src/looks/quickdraw.ts imports /solid`);
  }
  return [...all].map((path) => path.replace(out, FILES));
}

/** For whoever has chosen another look, ink or light: its style sheets in the place of the usual ones, and the color of a phone's bar. */
function inLook({ file, windows, others }: Written, version: string): string {
  const bars = Object.fromEntries(Object.entries(others).map(([name, one]) => [name, one.bars]));
  return `<script>
      {
        const { classList, dataset } = document.documentElement;
        const { ink, light } = dataset;
        const name = classList.contains("glass") ? "glass" : (ink || "bone") + (light ? "." + light : "");
        const bars = ${JSON.stringify(bars)}[name];
        if (bars) {
          document.querySelectorAll("meta[name=theme-color]").forEach((bar, k) => (bar.content = bars[k]));
          for (const sheet of document.querySelectorAll("style[data-qd]")) sheet.remove();
          const window = ${JSON.stringify(windows)}.findIndex((one) => matchMedia(one).matches);
          const href = \`${FILES}/first/${file}.\${name}.\${window}.css?${version}\`;
          document.write(\`<link id="look" rel="stylesheet" onerror="comeAgain()" href="\${href}" />\`);
        }
      }
    </script>`;
}
/**
 * What the build can't know about the page that is there: that the other look is chosen in the switch,
 * how many chats will stand in the menu, if any (src/pages/awaited.ts), and how far somebody had scrolled
 * who comes back now (src/places.ts). This stands right behind the page for a phone, which one sees before
 * the rest of the HTML has come.
 */
const HERE_NOW = `<script>
      function hereNow() {
        if (document.documentElement.classList.contains("glass")) {
          for (const bones of document.querySelectorAll("#page [aria-pressed=true]")) {
            bones.removeAttribute("aria-pressed");
            const next = bones.closest("[role=listitem]").nextElementSibling;
            next.querySelector("button").setAttribute("aria-pressed", "true");
          }
        }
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
        const isOther = document.querySelector("#look") !== null;
        for (const sheet of document.querySelectorAll("style[data-in]")) {
          if (isOther || !matchMedia(sheet.dataset.in).matches) sheet.remove();
          else sheet.media = sheet.dataset.media;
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
  const [usual, css] = [read("pages.html"), read("pages.css")];
  const version = /pages\.js\?(v=[\d.]+)/.exec(usual)?.[1] ?? "";
  mkdirSync(`${out}/first`, { recursive: true });
  for (const page of await writtenPages(made)) {
    const screens = page.screens.map((name) => `src/pages/${name}-screen.ts`);
    const sources = ["src/pages/pages-page.ts", ...screens];
    const scripts = scriptsFor(sources, made).filter((path) => !path.endsWith("/pages.js"));
    // One sees these at once, such as the logo, so they come before the scripts
    const pictures = new Set(page.body.match(/(?<=<img[^>]* src=")[^"]+/g));
    const first = 'rel="preload" as="image" crossorigin="anonymous" fetchpriority="high"';
    const head = [
      ...[...pictures].map((src) => `<link ${first} href="${src}" />`),
      ...scripts.map((path) => `<link rel="modulepreload" href="${path}" />`),
      ...[page.head, inLook(page, version)],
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
    for (const [name, { rules }] of Object.entries(page.others)) {
      for (const [window, some] of rules.entries()) {
        writeFileSync(`${out}/first/${page.file}.${name}.${String(window)}.css`, some);
      }
    }
  }
}
