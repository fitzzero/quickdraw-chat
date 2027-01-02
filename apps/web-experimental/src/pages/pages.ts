// All pages of the app that stand in one frame: which one is at which address, and what they share. How somebody gets
// from one to the next, quickdraw-ui knows (its docs/pages.md).
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { Skin } from "@fitzzero/quickdraw-ui/skin";
import { type Now, type Page, pages } from "@fitzzero/quickdraw-ui/web/pages";
import { connect } from "../app";
import { Standings } from "../dev/standing";
import type { PageLook, Puts } from "../looks/look";
import { PAGES as FILES, isLike } from "../ours";
import { frameOn } from "./awaited";
import { type Around, NOTHING_YET } from "./frame";
import { WIDTHS } from "./windows";

/** Whether `bun run dev` made this. */
declare const WATCHING: boolean;

/** There's one line to the server for all of them. */
export const connection = connect();
export const frame = frameOn(connection);

/** What is true on each of them. */
export interface Shared extends Around {
  /** Puts the look on a page that somebody wears. */
  readonly puts: Puts;
  /** How high the window is, in pixels. Only the home page goes by that, so it's as it was there last. */
  readonly high: number;
  /** While one develops, it's another one for each new code of the page that is there. */
  readonly times?: number;
}
/** The same, and where somebody is. */
export type SharedNow = Now<Shared>;
/** A page of ours: its address, and what is only true there. Each of them says in its `skin` what it wears. */
export type OurPage<Address extends string, State extends object> = Page<
  Shared,
  Address,
  State,
  Puts
>;
/** What changes something there. */
export type { Setter } from "@fitzzero/quickdraw-ui/engine";
export { engine } from "./engine";
/** A page as the build sees it, which only asks what it shows at first. What else is true there, its own code knows. */
export interface AnyPage {
  readonly tab: string | ((now: never) => string);
  start?(now: SharedNow, before: undefined): object;
  show(
    now: SharedNow,
    set: () => void,
    step: () => void,
  ): Filled | OurPage<string, Readonly<Record<never, never>>>;
}
type Load = () => Promise<{ readonly default: AnyPage; readonly look: PageLook }>;
/** Every page of ours.ts stands here, or this doesn't compile. Behind the `?` is what a page reads there. */
type Table = Readonly<
  Record<Exclude<keyof typeof FILES, "/auth/login"> | "/auth/login?error", Load>
>;
/** The code of each comes when somebody goes there, or is about to. */
const PAGES = {
  "/": () => import("./home-screen"),
  "/chats": () => import("./chats-screen"),
  "/chats/[chatId]": () => import("./chat-screen"),
  "/auth/login?error": () => import("./signin-screen"),
  "/account": () => import("./account-screen"),
  "/profile": () => import("./profile-screen"),
  "/admin": () => import("./admin-screen"),
  "/inputs": () => import("./inputs-screen"),
  // ── quickdraw-game:start ──
  "/scores": () => import("./scores-screen"),
  // ── quickdraw-game:end ──
} satisfies Table;

const NOWHERE = { nowhere: () => import("./nowhere-screen") } satisfies Record<string, Load>;

const known = new Map<Load, ReturnType<Load>>();
/**
 * Asks for the code of a page, and for none twice, unless it hasn't come. A browser takes a moment to answer that also
 * for what is there already, and then the first page would stand that much later.
 */
function codeOf(load: Load): ReturnType<Load> {
  const coming = known.get(load) ?? load();
  known.set(load, coming);
  coming.catch(() => known.delete(load));
  return coming;
}
type Loads = Readonly<Record<string, Load>>;
/** While one develops, each page goes on when its code is another one. */
export const standings = WATCHING ? new Standings(frame) : undefined;
function steady<T extends Loads>(table: T): T {
  if (WATCHING && standings) return standings.table(table);
  const all = Object.entries(table).map(([name, load]) => [name, () => codeOf(load)] as const);
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each of them gives the same as the one in there
  return Object.fromEntries(all) as T;
}

export const app = pages(steady(PAGES), {
  ...steady(NOWHERE),
  // quickdraw-ui asks for this first, and then the page puts on its own look with it
  skin: ({ puts }) => puts,
  widths: WIDTHS,
  // The first page begins with what a build can know as well (first.ts). So it says what stands in its HTML already,
  // and all the rest comes right after that (pages-page.ts)
  start: (): Shared => {
    const { look, awaited } = frame.now;
    // What asks for nothing, quickdraw-ui takes for the way to a look, and calls it at once
    const puts = (_: PageLook): Skin => {
      throw new Error("No look has come yet");
    };
    return { ...NOTHING_YET, look, awaited, puts, high: innerHeight };
  },
});

const files: Readonly<Record<string, string>> = FILES;
/** Each page with its path, what it reads behind the `?`, and the name of its HTML. */
export const EACH_PAGE = Object.entries<Load>(PAGES).map(([address, load]) => {
  const [path = "", asks] = address.split("?");
  return { path, asks, file: files[path] ?? "", load: () => codeOf(load) };
});
/** The one at this address, if there's one. */
export const pageAt = (path: string) => EACH_PAGE.find((one) => isLike(path, one.path));
