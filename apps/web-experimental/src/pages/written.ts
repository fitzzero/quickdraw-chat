// The HTML that each page has before any script, for the build (scripts/build.ts). It runs in Node, and
// takes the same code and the same drawings as a browser does. So nobody keeps a second page.
import { write } from "@fitzzero/quickdraw-ui/twin";
import { connect } from "../app";
import { EVERY_LOOK } from "../looks/every";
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
  /** The same in every other look, by its name. Only whoever has chosen one asks for it. */
  readonly others: Readonly<Record<string, Other>>;
}
interface Other {
  readonly rules: string;
  /** The color of the bar that a phone's browser has, by day and at night. */
  readonly bars: readonly [day: string, night: string];
}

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
    const all = EVERY_LOOK.map(({ look, puts }) =>
      write(firstOf(screen, { path: address, isPhone, across, look }), puts(own.look)),
    );
    const [body = "", ...others] = all.map((one) => one.body);
    if (others.some((other, k) => other !== (k === others.length - 1 ? inGlass(body) : body))) {
      throw new Error(`${address} doesn't say the same in all looks`);
    }
    shown = { heads: all.map(({ head }) => head), body };
  });
  if (shown === undefined) throw new Error(`${address} shows nothing`);
  return shown;
}

/** Windows beside each other that get the same, and the media query for all of those. */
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
    runsOf(all.map(({ heads }) => heads[look] ?? "")).flatMap(({ says, media: windows }) =>
      sheetsIn(says).map((sheet) => ({
        ...{ ...sheet, windows, is: sheet.media, media: mediaIn(windows, sheet) },
      })),
    );
  const bodies = runsOf(all.map(({ body }) => body));
  const shows = bodies.map(
    ({ media }, k) => `@media ${media}{[data-for="${String(k)}"]{display:block}}`,
  );
  return {
    ...{ file, title },
    body: bodies
      .map(
        ({ says, media }, k) =>
          `<div class="qd" data-for="${String(k)}" data-in="${media}">${says}</div>`,
      )
      .join(""),
    head: [
      `<style id="windows">[data-for]{display:none}${shows.join("")}</style>`,
      // `data-in` says in which windows it holds, and `data-media` what it is besides
      ...sheets(0).map(
        ({ about, windows, is, media, rules }) =>
          `<style ${about} data-in="${windows}" data-media="${is}" media="${media}">${rules}</style>`,
      ),
    ].join("\n"),
    others: Object.fromEntries(
      EVERY_LOOK.slice(1).map(({ name, bars }, k) => {
        const rules = sheets(k + 1).map((sheet) => `@media ${sheet.media}{${sheet.rules}}`);
        return [name, { bars, rules: rules.join("\n") }];
      }),
    ),
  };
}

export function written(): Promise<readonly Written[]> {
  // A page asks for its own address, and there's none in Node
  Object.assign(globalThis, { location: new URL("http://localhost/") });
  return Promise.all(Object.keys(OURS).map(pageAt));
}
