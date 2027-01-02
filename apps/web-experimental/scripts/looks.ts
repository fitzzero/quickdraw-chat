// What the HTML does about looks before any script of ours is there: it knows which one somebody wears, and
// asks for the files of that one alone. The build writes these few lines into it (written.ts).
import { FILES } from "../src/ours.ts";
import { LOOKS, USUAL } from "../src/looks/names.ts";

/** The place for `lookNow` in the HTML of the pages, and of the list of boards. */
const PLACE = '<script id="look"></script>';
/** By day and at night, in each ink. */
type Grounds = Readonly<Record<string, readonly [day: string, night: string]>>;
/**
 * Which look it is, by what the device keeps (src/looks/kept.ts, src/looks/light.ts and src/ink.ts), and the color
 * around the page. `first` is the name of the first picture (src/looks/choices.ts) for whoever has chosen
 * something, and nothing for everybody else. Which look is on stands in `data-wears`: `data-look` is quickdraw-ui's, for a
 * first picture that it has written itself.
 */
const lookNow = (inks: Grounds): string => `<script>
      {
        const looks = ${JSON.stringify(LOOKS)};
        const inks = ${JSON.stringify(inks)};
        const kept = (what) => {
          try {
            return localStorage.getItem("quickdraw-" + what) ?? "";
          } catch {
            return "";
          }
        };
        const { dataset, style } = document.documentElement;
        const light = /^(day|night)$/.exec(kept("light"))?.[0];
        const outside = matchMedia("(prefers-color-scheme: dark)").matches ? "night" : "day";
        const chosen = Object.hasOwn(looks, kept("look")) ? kept("look") : undefined;
        const look = chosen ?? ${JSON.stringify(USUAL)}[light ?? outside];
        const { name, side = light, around } = looks[look];
        const ink = Object.hasOwn(inks, kept("ink")) ? kept("ink") : "bone";
        const [day, night] = around ? [around, around] : inks[ink];
        const isUsual = !chosen && !light;
        dataset.wears = look;
        dataset.name = name;
        dataset.first = isUsual ? "" : around ? look : ink + (light ? "." + light : "");
        if (side && !isUsual) dataset.light = side;
        style.setProperty("--page", \`light-dark(\${day}, \${night})\`);
        for (const [k, bar] of document.querySelectorAll("meta[name=theme-color]").entries()) {
          bar.content = [day, night][side ? Number(side === "night") : k];
        }
      }
    </script>`;
/** This HTML with that in it. */
export function withLook(html: string, inks: Grounds): string {
  if (!html.includes(PLACE)) throw new Error(`The HTML has no ${PLACE}`);
  return html.replace(PLACE, () => lookNow(inks));
}

/**
 * The style sheet of whoever has chosen something, in the place of the usual one, and the files of the look
 * that somebody wears: a browser asks for them at once, and not only when a script wants them. Whoever has set other
 * letters in their browser gets one more sheet. An iPhone only says in a font of its own how large they are.
 */
export const itsFiles = (
  { file, windows }: { readonly file: string; readonly windows: readonly string[] },
  files: Readonly<Record<string, readonly string[]>>,
  version: string,
): string => `<script>
      {
        const { dataset, style } = document.documentElement;
        const { wears: look, first } = dataset;
        for (const file of ${JSON.stringify(files)}[look]) {
          const about = file.endsWith(".js") ? "modulepreload" : 'preload" as="font" crossorigin="';
          document.write(\`<link rel="\${about}" href="${FILES}/\${file}" />\`);
        }
        const window = ${JSON.stringify(windows)}.findIndex((one) => matchMedia(one).matches);
        const add = (name) => {
          const href = \`${FILES}/first/${file}.\${name}.\${window}.css?${version}\`;
          document.write(\`<link data-first rel="stylesheet" href="\${href}" />\`);
        };
        if (first) {
          for (const usual of document.querySelectorAll("style[data-usual]")) usual.remove();
          add(first);
        }
        const isPhone = CSS.supports("-webkit-touch-callout", "none");
        style.font = isPhone ? "-apple-system-body" : "medium sans-serif";
        const { fontSize } = getComputedStyle(document.documentElement);
        style.font = "";
        if (fontSize !== (isPhone ? "17px" : "16px")) add("letters-" + look);
      }
    </script>`;
/** In a script behind the page: the look that is on, among all of them, and on the button that has its name. */
export const NAMED = `const { name } = document.documentElement.dataset;
        for (const look of document.querySelectorAll("#page [aria-label='Each look'] button")) {
          if (look.textContent === name) look.setAttribute("aria-pressed", "true");
          else look.removeAttribute("aria-pressed");
        }
        for (const button of document.querySelectorAll("#page [aria-label^='Look: ']")) {
          button.setAttribute("aria-label", "Look: " + name);
          button.querySelector("p:last-of-type").textContent = name;
        }`;
