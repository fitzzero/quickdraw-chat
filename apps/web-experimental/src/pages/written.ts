// The HTML that each page has before any script, for the build (scripts/build.ts). It runs in Node, and
// takes the same code and the same drawings as a browser does. So nobody keeps a second page.
import { INKS } from "@fitzzero/quickdraw-ui/skin";
import { write } from "@fitzzero/quickdraw-ui/twin";
import { connect } from "../app";
import { bones } from "../looks/bones";
import type { Puts } from "../looks/look";
import { quickdraw } from "../looks/quickdraw";
import { OURS } from "./addresses";
import { firstOf } from "./first";
import { Frame } from "./frame";
import { WINDOWS, mediaOf } from "./windows";

export interface Written {
  readonly file: string;
  readonly title: string;
  /** The page for each window, one behind the other. The style sheets show one of them. */
  readonly body: string;
  /** Its style sheets in the usual look and ink. */
  readonly head: string;
  /** The rules of all its sheets in every other look, by name. Only whoever has chosen one asks for it. */
  readonly others: Readonly<Record<string, string>>;
}
/** The bones in every ink, the usual one first, and the look "Quickdraw", which is called as its class is (pages.html). */
const LOOKS: readonly (readonly [name: string, puts: Puts])[] = [
  ...INKS.map((ink) => [ink.name, bones(ink)] as const),
  ["glass", quickdraw],
];

/** A style sheet as quickdraw-ui writes it. */
interface Sheet {
  readonly about: string;
  readonly media: string;
  readonly rules: string;
}
const SHEET =
  /<style (?<about>data-qd[^>]*?)(?: media="(?<media>[^"]*)")?>\n(?<rules>[^]*?)\n<\/style>/gu;
const sheetsIn = (head: string): readonly Sheet[] =>
  [...head.matchAll(SHEET)].map(({ groups: { about = "", media = "", rules = "" } = {} }) => ({
    ...{ about, media, rules },
  }));
/** The media query for one of them that only holds in these windows. */
function mediaIn(windows: string, { media }: Sheet): string {
  if (media === "") return windows;
  const isNight = media === "(prefers-color-scheme:dark)";
  return `${windows} and (prefers-color-scheme:${isNight ? "dark" : "light"})`;
}

/** A page in all looks, for one window. */
interface Shown {
  /** By the looks' numbers. */
  readonly heads: readonly string[];
  readonly body: string;
}
/**
 * All that the HTML of a page says about its look is which one is chosen in the switch. A script in there
 * does the same for whoever has chosen this one (pages.html).
 */
const inGlass = (body: string): string =>
  body
    .replaceAll(' aria-pressed="true">Bones<', ">Bones<")
    .replaceAll(">Quickdraw</button>", ' aria-pressed="true">Quickdraw</button>');

async function shownIn(address: string, window: (typeof WINDOWS)[number]): Promise<Shown> {
  const { isPhone, across } = window;
  const own = await OURS[address]?.load();
  const connection = connect();
  const stand = { path: address, connection, frame: new Frame(connection), go: () => undefined };
  let shown: Shown | undefined;
  own?.open(stand)((screen) => {
    const all = LOOKS.map(([name, puts]) => {
      const look = name === "glass" ? "quickdraw" : "bones";
      return write(firstOf(screen, { path: address, isPhone, across, look }), puts(own.look));
    });
    const [body = "", ...others] = all.map((one) => one.body);
    if (others.some((other, k) => other !== (k === others.length - 1 ? inGlass(body) : body))) {
      throw new Error(`${address} doesn't say the same in all looks`);
    }
    shown = { heads: all.map(({ head }) => head), body };
  });
  if (shown === undefined) throw new Error(`${address} shows nothing`);
  return shown;
}

/** Windows beside each other that get the same, with the number of the first and of the last one. */
function runsOf(all: readonly string[]) {
  const runs: { readonly says: string; readonly first: number; last: number }[] = [];
  for (const [k, says] of all.entries()) {
    const before = runs.at(-1);
    if (before?.says === says) before.last = k;
    else runs.push({ says, first: k, last: k });
  }
  return runs.map((run) => ({ ...run, media: mediaOf(run.first, run.last) }));
}

async function pageAt(address: string): Promise<Written> {
  const { file = "", title = "" } = OURS[address] ?? {};
  const all = await Promise.all(WINDOWS.map((window) => shownIn(address, window)));
  /** Its sheets in this look, and in which windows each of them holds. */
  const sheets = (look: number) =>
    runsOf(all.map(({ heads }) => heads[look] ?? "")).flatMap(({ says, media }) =>
      sheetsIn(says).map((sheet) => ({ ...sheet, is: sheet.media, media: mediaIn(media, sheet) })),
    );
  const bodies = runsOf(all.map(({ body }) => body));
  const shows = bodies.map(
    ({ first, media }) => `@media ${media}{[data-for="${String(first)}"]{display:block}}`,
  );
  return {
    ...{ file, title },
    body: bodies
      .map(({ says, first, last }) => {
        const windows = `data-for="${String(first)}" data-last="${String(last)}"`;
        return `<div class="qd" ${windows}>${says}</div>`;
      })
      .join(""),
    head: [
      `<style>[data-for]{display:none}${shows.join("")}</style>`,
      // `data-media` says what the sheet is without the windows
      ...sheets(0).map(
        ({ about, is, media, rules }) =>
          `<style ${about} data-media="${is}" media="${media}">${rules}</style>`,
      ),
    ].join("\n"),
    others: Object.fromEntries(
      LOOKS.slice(1).map(([name], k) => [
        name,
        sheets(k + 1)
          .map(({ media, rules }) => `@media ${media}{${rules}}`)
          .join("\n"),
      ]),
    ),
  };
}

export function written(): Promise<readonly Written[]> {
  // A page asks for its own address, and there's none in Node
  Object.assign(globalThis, { location: new URL("http://localhost/") });
  return Promise.all(Object.keys(OURS).map(pageAt));
}
