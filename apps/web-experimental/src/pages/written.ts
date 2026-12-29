// The HTML that each page has before any script, for the build (scripts/build.ts). It runs in Node, and
// takes the same code and the same drawings as a browser does. So nobody keeps a second page.
import { write } from "@fitzzero/quickdraw-ui/twin";
import { SITE_NAME, SITE_TAGLINE_LONG, SITE_TITLE, siteUrl } from "../../../web/src/lib/site";
import { connect } from "../app";
import { EVERY_LOOK } from "../looks/every";
import { OURS } from "./addresses";
import { firstOf } from "./first";
import { Frame, LATEST } from "./frame";
import { WINDOWS, mediaOf } from "./windows";

export interface Written {
  readonly file: string;
  /**
   * The screens whose code has to be there before anything happens on the page, by the names of their files:
   * its own, and on a private one also what stands there for whoever isn't signed in (`SIGNED_OUT`).
   */
  readonly screens: readonly string[];
  readonly title: string;
  /** What a search engine reads, and whoever gets a link to it. */
  readonly about: readonly string[];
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
  /**
   * The style sheets for whoever has chosen something, by its name: an ink or the glass, such as "blue", or
   * an ink in one light, such as "blue.night". Nobody else asks for them.
   */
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
const [DAY, NIGHT] = ["(prefers-color-scheme:light)", "(prefers-color-scheme:dark)"];
/** By day or at night, or both. quickdraw-ui says "not at night" for the day, which can't stand behind an "and". */
const sideOf = ({ media }: Sheet): string => (media === "" || media === NIGHT ? media : DAY);

/** All that these sheets say, by day and at night. */
const inBoth = (sheets: readonly Sheet[]): string =>
  sheets.map((sheet) => `@media ${sideOf(sheet) || "all"}{${sheet.rules}}`).join("\n");
/** And for whoever has chosen one of both. */
const inOne = (sheets: readonly Sheet[], light: string): string =>
  sheets.flatMap((sheet) => (["", light].includes(sideOf(sheet)) ? sheet.rules : [])).join("\n");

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

/** The same as in the standard app (its app/layout.tsx). */
function aboutOf(address: string): readonly string[] {
  const says = (words: string): string =>
    `content="${words.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}" />`;
  const link = {
    ...{ title: SITE_NAME, description: SITE_TAGLINE_LONG, site_name: SITE_NAME, type: "website" },
    // Somebody else's server asks for it
    image: new URL("/opengraph-image", siteUrl()).href,
    "image:alt": SITE_TITLE,
  };
  return [
    `<meta name="description" ${says(SITE_TAGLINE_LONG)}`,
    ...Object.entries(link).map(([name, words]) => `<meta property="og:${name}" ${says(words)}`),
    `<meta name="twitter:card" ${says("summary_large_image")}`,
    // What somebody adds to a link, such as where it's from, makes no other page
    `<link rel="canonical" href="${address}" />`,
  ];
}

async function pageAt(address: string): Promise<Written> {
  const { file = "", title = "", isPrivate } = OURS[address] ?? {};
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
    screens: isPrivate ? [file, "nowhere"] : [file],
    // Nobody finds a page in a search that's only for whoever is signed in
    about: isPrivate ? ['<meta name="robots" content="noindex" />'] : aboutOf(address),
    head: `<style id="windows">[data-for]{display:none}${shows}</style>\n${heads[0]?.html ?? ""}`,
    body: pages[0]?.html ?? "",
    // The pages are much alike, so they weigh less right behind each other
    wider: [...pages.slice(1), ...heads.slice(1)]
      .map(({ media, html }) => `<noscript data-in="${media}">${html}</noscript>`)
      .join(""),
    others: Object.fromEntries(
      EVERY_LOOK.flatMap(({ name, look, bars: [day, night] }, k): [string, Other][] => {
        const sheets = sheetsOf(k);
        const own: [string, Other] = [name, { bars: [day, night], rules: sheets.map(inBoth) }];
        // The glass has only a night
        if (look !== "bones") return [own];
        const lights: [string, Other][] = [
          [`${name}.day`, { bars: [day, day], rules: sheets.map((one) => inOne(one, DAY)) }],
          [
            `${name}.night`,
            { bars: [night, night], rules: sheets.map((one) => inOne(one, NIGHT)) },
          ],
        ];
        // The usual one stands in the HTML
        return k === 0 ? lights : [own, ...lights];
      }),
    ),
  };
}

export function written(): Promise<readonly Written[]> {
  // A page asks for its own address, and there's none in Node
  Object.assign(globalThis, { location: new URL("http://localhost/") });
  return Promise.all(Object.keys(OURS).map(pageAt));
}
