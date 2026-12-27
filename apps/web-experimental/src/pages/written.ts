// The HTML that each page has before any script, for the build (scripts/build.ts). It runs in Node, and
// takes the same code and the same drawings as a browser does. So nobody keeps a second page.
import { write } from "@fitzzero/quickdraw-ui/twin";
import { connect } from "../app";
import { EVERY_LOOK } from "../looks/every";
import { OURS } from "./addresses";
import { firstOf } from "./first";
import { Frame, LATEST } from "./frame";
import { WINDOWS, mediaOf } from "./windows";

export interface Written {
  readonly file: string;
  readonly title: string;
  /** The page for a phone, and its style sheets in the usual look and ink. */
  readonly head: string;
  readonly body: string;
  /**
   * The same for wider windows. A browser that runs scripts reads that as plain text, so a phone shows its
   * page before this has come, and nobody finds anything twice. A script in the HTML takes what is right
   * for this window. Without any script, the style sheets do that.
   */
  readonly wider: string;
  /** The windows that have the same sheets, as media queries. */
  readonly windows: readonly string[];
  /** The style sheets in every other look, by its name. Only whoever has chosen one asks for them. */
  readonly others: Readonly<Record<string, Other>>;
}
interface Other {
  /** For each of the `windows`. */
  readonly rules: readonly string[];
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
/** By day or at night, or both. quickdraw-ui says "not at night" for the day, which can't stand behind an "and". */
const sideOf = ({ media }: Sheet): string =>
  media === "" || media === "(prefers-color-scheme:dark)" ? media : "(prefers-color-scheme:light)";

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
  const { chat, load } = OURS[address] ?? {};
  const own = await load?.();
  const connection = connect();
  const stand = { path: address, connection, frame: new Frame(connection), go: () => undefined };
  let shown: Shown | undefined;
  own?.open(stand)((screen) => {
    const all = EVERY_LOOK.map(({ look, puts }) =>
      // The most chats that can stand there. A script takes away those that aren't awaited
      write(
        firstOf(screen, { path: address, isPhone, across, look, awaited: LATEST, chat }),
        puts(own.look),
      ),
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

/** `data-in` says in which windows a sheet holds, and `data-media` what it is besides. */
function sheetIn(windows: string, sheet: Sheet): string {
  const media = [windows, sideOf(sheet)].filter(Boolean).join(" and ");
  const about = `data-in="${windows}" data-media="${sheet.media}" media="${media}"`;
  return `<style ${sheet.about} ${about}>${sheet.rules}</style>`;
}

async function pageAt(address: string): Promise<Written> {
  const { file = "", title = "" } = OURS[address] ?? {};
  const all = await Promise.all(WINDOWS.map((window) => shownIn(address, window)));
  const runs = runsOf(all.map(({ heads }) => heads.join("\n")));
  /** Its sheets in this look, in each of the windows. */
  const sheetsOf = (look: number) =>
    runs.map(({ first }) => sheetsIn(all[first]?.heads[look] ?? ""));
  const heads = sheetsOf(0).map((sheets, k) => {
    const media = runs[k]?.media ?? "all";
    return { media, html: sheets.map((sheet) => sheetIn(media, sheet)).join("\n") };
  });
  const pages = runsOf(all.map(({ body }) => body)).map(({ says, media }, k) => ({
    media,
    html: `<div class="qd" data-for="${String(k)}" data-in="${media}">${says}</div>`,
    shows: `@media ${media}{[data-for="${String(k)}"]{display:block}}`,
  }));
  const shows = pages.map((page) => page.shows).join("");
  return {
    ...{ file, title, windows: runs.map(({ media }) => media) },
    head: `<style id="windows">[data-for]{display:none}${shows}</style>\n${heads[0]?.html ?? ""}`,
    body: pages[0]?.html ?? "",
    // The pages are much alike, so they weigh less right behind each other
    wider: [...pages.slice(1), ...heads.slice(1)]
      .map(({ media, html }) => `<noscript data-in="${media}">${html}</noscript>`)
      .join(""),
    others: Object.fromEntries(
      EVERY_LOOK.slice(1).map(({ name, bars }, k) => {
        const rules = sheetsOf(k + 1).map((sheets) =>
          sheets.map((sheet) => `@media ${sideOf(sheet) || "all"}{${sheet.rules}}`).join("\n"),
        );
        return [name, { bars, rules }];
      }),
    ),
  };
}

export function written(): Promise<readonly Written[]> {
  // A page asks for its own address, and there's none in Node
  Object.assign(globalThis, { location: new URL("http://localhost/") });
  return Promise.all(Object.keys(OURS).map(pageAt));
}
