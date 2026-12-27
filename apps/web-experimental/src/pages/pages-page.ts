// All pages of the app that quickdraw-ui draws in the frame, below /experimental. One HTML and one
// line to the server for all of them. The code of each comes when somebody goes there.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { type Playing, play } from "@fitzzero/quickdraw-ui/web";
import { HERE, connect, find } from "../app";
import { Router } from "../go";
import { dye, keptInk } from "../ink";
import { type Page, pageAt } from "./addresses";
import { Frame } from "./frame";
import { type PageLook, lookOf } from "./look";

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
/** Shows a page in its look. */
function show<S extends object>(screen: Screen<S>, look: PageLook): void {
  const skin = lookOf(ink, look);
  if (playing === undefined) {
    root.replaceChildren();
    playing = play(root, screen, { skin, checks });
  } else {
    playing.wear(skin);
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
/**
 * One of its files hasn't come: all browsers say something about an import then. Whatever else goes
 * wrong is a mistake in the page, and loading it again doesn't help.
 */
function whenMissing(error: unknown): undefined {
  if (error instanceof TypeError && /import/iu.test(error.message)) return undefined;
  if (playing === undefined) find("#page > p", HTMLElement).textContent = "This page didn't start.";
  throw error;
}

/** What somebody has opened. It keeps what was there last for when they come back. */
const opened = new Map<string, () => void>();
async function open(page: Page): Promise<() => void> {
  const { look, open: begin } = await page.load();
  const shows = begin({ connection, frame });
  return () => {
    shows((screen) => {
      show(screen, look);
    });
  };
}

const router = new Router({
  isOurs: (address) => address.pathname.startsWith(`${HERE}/`) && !isElsewhere(pathOf(address)),
  load: async (address) => {
    const path = pathOf(address);
    const page = pageAt(path, ADDRESSES);
    const draw = opened.get(path) ?? (await open(page).catch(whenMissing));
    if (draw === undefined) return undefined;
    opened.set(path, draw);
    return {
      title: page.title,
      // quickdraw-ui is about to learn where somebody was on a page (`at`), and to say it
      show: () => {
        frame.set({ path, open: null });
        draw();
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
