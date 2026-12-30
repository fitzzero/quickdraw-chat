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
  /** While one develops, it's another one for each new code of the page that is there. */
  readonly times?: number;
}
/** The same, and where somebody is. */
export type SharedNow = Now<Shared>;
/** A page of ours: its address, and what is only true there. */
export type OurPage<Address extends string, State extends object> = Page<Shared, Address, State>;
/** What changes something there. */
export type { Setter } from "@fitzzero/quickdraw-ui/engine";
/** A page as the build sees it, which only asks what it shows at first. What else is true there, its own code knows. */
export interface AnyPage {
  readonly tab: string | ((now: never) => string);
  start?(now: SharedNow, before: undefined): object;
  show(now: SharedNow, set: () => void, step: () => void): Filled | Page<Shared>;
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
  // ── quickdraw-game:start ──
  "/scores": () => import("./scores-screen"),
  // ── quickdraw-game:end ──
} satisfies Table;

const NOWHERE = { nowhere: () => import("./nowhere-screen") } satisfies Record<string, Load>;

/** While one develops, each page goes on when its code is another one. */
export const standings = WATCHING ? new Standings(frame) : undefined;
const steady = <T extends Readonly<Record<string, Load>>>(table: T): T =>
  WATCHING && standings ? standings.table(table) : table;

export const app = pages(steady(PAGES), {
  ...steady(NOWHERE),
  skin: (): Skin => {
    throw new Error("Each page says its own look, and this one doesn't");
  },
  widths: WIDTHS,
  // The first page begins with what a build can know as well (first.ts). So it says what stands in its HTML already
  start: (): Shared => {
    const { look, awaited } = frame.now;
    const puts = (): Skin => {
      throw new Error("No look has come yet");
    };
    return { ...NOTHING_YET, look, awaited, puts };
  },
  // And right after that, all the rest
  follow: (set) => {
    const hear = (around: Around): void => {
      set(() => around);
    };
    hear(frame.now);
    return frame.follow(hear);
  },
});

const files: Readonly<Record<string, string>> = FILES;
/** Each page with its path, what it reads behind the `?`, and the name of its HTML. */
export const EACH_PAGE = Object.entries<Load>(PAGES).map(([address, load]) => {
  const [path = "", asks] = address.split("?");
  return { path, asks, file: files[path] ?? "", load };
});
/** The one at this address, if there's one. */
export const pageAt = (path: string) => EACH_PAGE.find((one) => isLike(path, one.path));
