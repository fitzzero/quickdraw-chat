// All pages of the app that quickdraw-ui draws in the frame, below /experimental. One HTML and one
// line to the server for all of them. The code of each comes when somebody goes there.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { type Playing, play } from "@fitzzero/quickdraw-ui/web";
import { HERE, connect, find } from "../app";
import { Router } from "../go";
import { dye, keptInk } from "../ink";
import { type Shows, pageAt } from "./addresses";
import { Frame } from "./frame";
import { pagesLook } from "./look";

/** scripts/build.ts writes these in here: the standard app's addresses, and whether `bun run dev` made this. */
declare const ADDRESSES: readonly string[];
declare const WATCHING: boolean;
/** It writes this one into the HTML. */
declare function comeAgain(): Promise<void>;

const connection = connect();
const frame = new Frame(connection);
const ink = keptInk();
dye(ink);

const phone = matchMedia("(max-width: 899.95px)");
const measure = (): void => {
  frame.set({ isPhone: phone.matches });
};
phone.addEventListener("change", measure);
measure();

const checks = WATCHING
  ? watch((what) => {
      // oxlint-disable-next-line no-console -- where a developer looks
      console.warn(what);
    })
  : undefined;
const root = find("#page", HTMLElement);
let playing: Playing | undefined;
function show<S extends object>(screen: Screen<S>): void {
  if (playing === undefined) {
    root.replaceChildren();
    playing = play(root, screen, { skin: pagesLook(ink), checks });
  } else {
    playing.show(screen);
  }
}

/** The address as the standard app has it. */
const pathOf = ({ pathname }: URL): string =>
  pathname
    .slice(HERE.length)
    .replace(/^\/+/, "/")
    .replace(/(?<=.)\/$/, "") || "/";
/** These have an HTML of their own, and what has a dot in its name is a file. */
const isElsewhere = (path: string): boolean => /^\/(?:$|(?:board|lab)(?:\/|$))|\./.test(path);
/** What somebody has opened. It keeps what was there last for when they come back. */
const opened = new Map<string, Shows>();

const router = new Router({
  isOurs: (address) => address.pathname.startsWith(`${HERE}/`) && !isElsewhere(pathOf(address)),
  load: async (address) => {
    const path = pathOf(address);
    const page = pageAt(path, ADDRESSES);
    const shows = opened.get(path) ?? (await page.load()).open({ connection, frame });
    opened.set(path, shows);
    return {
      title: page.title,
      // quickdraw-ui is about to learn where somebody was on a page (`at`), and to say it
      show: () => {
        frame.set({ path, open: null });
        shows(show);
      },
    };
  },
  place: () => undefined,
  waits: (isWaiting) => {
    frame.set({ isWaiting });
  },
  comeAgain: () => {
    void comeAgain();
  },
});
router.start();
// Whatever is there belongs to whoever was signed in, so somebody else begins anew
let known: string | null | undefined;
connection.onHello(({ userId }) => {
  if (known !== undefined && known !== userId) location.reload();
  known = userId;
});
connection.open();
