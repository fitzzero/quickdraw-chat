// The HTML that each page has before any script, for the build (scripts/written.ts). It runs in Node, and
// takes the same code and the same drawings as a browser does. So nobody keeps a second page.
import { write } from "@fitzzero/quickdraw-ui/twin";
import { connect } from "../app";
import {
  SITE_NAME,
  SITE_PICTURE,
  SITE_TAGLINE_LONG,
  SITE_TITLE,
  siteUrl,
} from "../from-standard/site";
import { type Chosen, EACH_CHOICE, lettersIn, unnamed, usualIn } from "../looks/choices";
import type { Light } from "../looks/light";
import { OURS } from "./addresses";
import { firstOf } from "./first";
import { Frame, LATEST } from "./frame";
import { type Both, type Rules, apart, inBoth, lettersFor, rulesFor } from "./rules";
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
  /** The page for a phone, and its style sheets in the usual look. */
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
   * What each choice (choices.ts) has in the place of the usual look, by its name and for each of the `windows`. And by
   * `letters-` and the name of a look what comes on top of that for whoever has set other letters in their browser.
   */
  readonly others: Readonly<Record<string, readonly string[]>>;
}

/** A picture of a page in one light. */
interface Picture {
  readonly body: string;
  readonly rules: Rules;
  readonly letters: string;
}
/** The same page in all looks, for one window. */
interface Shown {
  readonly body: string;
  /** Without a name, it's the usual look. */
  readonly looks: ReadonlyMap<string | undefined, Both<Rules>>;
  /** They're the same by day as at night, and in each ink. */
  readonly letters: ReadonlyMap<string, string>;
}
/** What several choices wear in the same light is drawn only once, because that takes a while. */
function once(draw: (look: Chosen, light: Light) => Picture): typeof draw {
  const known = new Map<Chosen["wears"], Partial<Record<Light, Picture>>>();
  return (choice, light) => {
    const own = known.get(choice.wears) ?? {};
    const picture = own[light] ?? draw(choice, light);
    known.set(choice.wears, { ...own, [light]: picture });
    return picture;
  };
}
function shownWith(address: string, draw: (look: Chosen, light: Light) => Picture): Shown {
  const [known, letters] = [new Map<string, string>(), new Map<string, string>()];
  const rulesOf = (choice: Chosen, light: Light): Rules => {
    const { body, rules, letters: its } = draw(choice, light);
    known.set(unnamed(body, choice.look), body);
    letters.set(`letters-${choice.look}`, its);
    return [...lettersIn(choice), ...rules];
  };
  const looks = new Map<string | undefined, Both<Rules>>([
    [undefined, [rulesOf(usualIn("day"), "day"), rulesOf(usualIn("night"), "night")]],
  ]);
  const [[, body] = ["", ""]] = known;
  for (const choice of EACH_CHOICE) {
    const { name, light } = choice;
    looks.set(name, [rulesOf(choice, light ?? "day"), rulesOf(choice, light ?? "night")]);
  }
  if (known.size > 1) throw new Error(`${address} doesn't say the same in all looks`);
  return { body, looks, letters };
}
async function shownIn(address: string, window: (typeof WINDOWS)[number]): Promise<Shown> {
  const { isPhone, across } = window;
  const { chat, load } = OURS[address] ?? {};
  const own = await load?.();
  const connection = connect();
  const stand = { path: address, connection, frame: new Frame(connection), go: () => undefined };
  let shown: Shown | undefined;
  own?.open(stand)((screen) => {
    const draw = once(({ look, wears }, light) => {
      // The most chats that can stand there. A script takes away those that aren't awaited
      const known = { path: address, isPhone, across, look, awaited: LATEST, chat };
      const { body, head } = write(firstOf(screen, known), wears(own.look, light));
      return { body, rules: rulesFor(body, head), letters: lettersFor(body, head) };
    });
    shown = shownWith(address, draw);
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

/** The same as in the standard app (its app/layout.tsx). */
function aboutOf(address: string): readonly string[] {
  const says = (words: string): string =>
    `content="${words.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}" />`;
  const link = {
    ...{ title: SITE_NAME, description: SITE_TAGLINE_LONG, site_name: SITE_NAME, type: "website" },
    // Somebody else's server asks for it
    image: new URL(SITE_PICTURE, siteUrl()).href,
    ...{ "image:width": "1200", "image:height": "630" },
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

const sheet = (rules: string, about = ""): string => `<style data-first${about}>${rules}</style>`;

/** The addresses of all pages. */
export const EACH_PAGE: readonly string[] = Object.keys(OURS);

export async function written(address: string): Promise<Written> {
  // A page asks for its own address, and there's none in Node
  Object.assign(globalThis, { location: new URL("http://localhost/") });
  const { file = "", title = "", isPrivate } = OURS[address] ?? {};
  const all = await Promise.all(WINDOWS.map((window) => shownIn(address, window)));
  // Most rules are about how large something is, and that's the same in all looks
  const { same: everywhere } = apart(all.flatMap(({ looks }) => [...looks.values()].flat()));
  const isOwn = (rule: string): boolean => !everywhere.includes(rule);
  const windows = all.map(({ looks, letters }) => {
    const { same, others } = apart([...looks.values()].flat().map((rules) => rules.filter(isOwn)));
    const own = [...looks.keys()].map((name, k) => {
      const [day = [], night = []] = others.slice(2 * k, 2 * k + 2);
      return [name, inBoth([day, night])] as const;
    });
    return { sizes: same.join("\n"), own: new Map([...own, ...letters]) };
  });
  const runs = runsOf(windows.map(({ sizes, own }) => [sizes, ...own.values()].join("\n")));
  const heads = runs.map(({ first, media }) => {
    const { sizes = "", own } = windows[first] ?? {};
    const about = ` data-in="${media}" media="${media}"`;
    return {
      media,
      html: sheet(sizes, about) + sheet(own?.get(undefined) ?? "", ` data-usual${about}`),
    };
  });
  const pages = runsOf(all.map(({ body }) => body)).map(({ says, media }, k) => ({
    media,
    html: `<div class="qd" data-for="${String(k)}" data-in="${media}">${says}</div>`,
    shows: `@media ${media}{[data-for="${String(k)}"]{display:block}}`,
  }));
  const shows = pages.map((page) => page.shows).join("");
  const names = [...(windows[0]?.own.keys() ?? [])].filter((name) => name !== undefined);
  return {
    ...{ file, title, windows: runs.map(({ media }) => media) },
    screens: isPrivate ? [file, "nowhere"] : [file],
    // Nobody finds a page in a search that's only for whoever is signed in
    about: isPrivate ? ['<meta name="robots" content="noindex" />'] : aboutOf(address),
    head: [
      `<style id="windows">[data-for]{display:none}${shows}</style>`,
      ...[sheet(everywhere.join("\n")), heads[0]?.html ?? ""],
    ].join("\n"),
    body: pages[0]?.html ?? "",
    // The pages are much alike, so they weigh less right behind each other
    wider: [...pages.slice(1), ...heads.slice(1)]
      .map(({ media, html }) => `<noscript data-in="${media}">${html}</noscript>`)
      .join(""),
    others: Object.fromEntries(
      names.map((name) => [name, runs.map(({ first }) => windows[first]?.own.get(name) ?? "")]),
    ),
  };
}

export { INK_GROUNDS } from "../looks/choices";
