// All pages of the app that quickdraw-ui draws, at /experimental and below. One HTML and one
// line to the server for all of them. The code of each comes when somebody goes there.
import type { Place } from "@fitzzero/quickdraw-ui/web";
import { HERE, connect, find, here } from "../app";
import { Router } from "../go";
import { keptInk } from "../ink";
import { type LookName, keepLook, keptLook, loadLook, surround } from "../looks/kept";
import type { Puts } from "../looks/look";
import { type Page, SIGNED_OUT, pageAt } from "./addresses";
import { frameOn } from "./awaited";
import { type Coming, Stage } from "./stage";
import { WINDOWS } from "./windows";

/** scripts/build.ts writes the standard app's addresses in here. */
declare const ADDRESSES: readonly string[];
/** It writes this one into the HTML. */
declare function comeAgain(): Promise<void>;

const connection = connect();
const frame = frameOn(connection);
const ink = keptInk();

/** Each window that is wider than the one before. */
const wider = WINDOWS.slice(1).map(({ from }) => matchMedia(`(min-width: ${String(from)}px)`));
const measure = (): void => {
  const { isPhone = false, across = 3 } =
    WINDOWS[wider.filter(({ matches }) => matches).length] ?? {};
  frame.set({ isPhone, across });
};
for (const width of wider) width.addEventListener("change", measure);
measure();

const stage = new Stage(find("#page", HTMLElement), frame);
/** The look that all pages wear. Its file may still be on its way. */
let worn = keptLook();
let look: Promise<Puts> = loadLook(worn, ink);
surround(worn, ink);
frame.set({ look: worn });

/** The look that is chosen by the time its file is there. */
async function chosenLook(): Promise<Puts> {
  const now = look;
  const puts = await now;
  return now === look ? puts : chosenLook();
}
/** Puts another look on the page that is there, and on each one after it. */
async function wear(chosen: LookName): Promise<void> {
  worn = chosen;
  keepLook(chosen);
  look = loadLook(chosen, ink);
  const puts = await look;
  if (worn !== chosen) return;
  surround(chosen, ink);
  stage.wear(puts);
}

/** The address as the standard app has it. */
const pathOf = ({ pathname }: URL): string =>
  pathname
    .slice(HERE.length)
    .replace(/^\/+/, "/")
    .replace(/(?<=.)\/$/, "") || "/";
/** These have an HTML of their own, and what has a dot in its name is a file. */
const isElsewhere = (path: string): boolean => /^\/(?:board|lab)(?:\/|$)|\./.test(path);
/**
 * One of its files hasn't come: all browsers say something about an import then. Whatever else goes
 * wrong is a mistake in the page, and loading it again doesn't help.
 */
function whenMissing(error: unknown): undefined {
  if (error instanceof TypeError && /import/iu.test(error.message)) return undefined;
  if (!stage.hasBegun) stage.say("This page didn't start.");
  throw error;
}

type Draws = (coming: Coming) => void;
/** `isOwn`: it's the page of that address, and not the one in the place of it. */
async function drawsOf(path: string, load: Page["load"], isOwn: boolean): Promise<Draws> {
  const { look: own, open: opens } = await load();
  const shows = opens({ path, connection, frame, go });
  return (coming) => {
    shows((screen) => {
      stage.show(screen, { own, path: isOwn ? path : undefined }, coming);
    });
  };
}
/** Whoever isn't signed in gets another page in the place of a private one. */
async function open(path: string, { load, isPrivate }: Page): Promise<Draws> {
  const gate = isPrivate && drawsOf(path, SIGNED_OUT, false);
  const [own, closed] = await Promise.all([drawsOf(path, load, true), gate]);
  return (coming) => {
    (frame.now.who === "nobody" && closed ? closed : own)(coming);
  };
}
/** What somebody has opened. It keeps what was there last for when they come back. */
const opened = new Map<string, Draws>();
/** The private page that is there. */
let locked: Draws | undefined;
/** What the page is called that is there. */
let name = "";

const router = new Router<Place>({
  isOurs: (address) =>
    `${address.pathname}/`.startsWith(`${HERE}/`) && !isElsewhere(pathOf(address)),
  load: async (address) => {
    const path = pathOf(address);
    const next = pageAt(path, ADDRESSES);
    const come = async () => {
      const draw = await (opened.get(path) ?? open(path, next));
      // Only now, because somebody can choose another look while the page is on its way
      return { draw, puts: await chosenLook() };
    };
    const both = await come().catch(whenMissing);
    if (both === undefined) return undefined;
    const { draw, puts } = both;
    opened.set(path, draw);
    return {
      show: (at) => {
        name = next.title;
        frame.set({ path, open: null });
        locked = next.isPrivate && draw;
        draw({ puts, at });
      },
    };
  },
  place: () => stage.place(),
  waits: (isWaiting) => {
    frame.set({ isWaiting });
  },
  comeAgain: () => {
    void comeAgain();
  },
});
function go(path: string): void {
  router.go(new URL(here(path), location.href));
}
router.start();
/** Somebody has signed out, here or elsewhere. */
let isOut = false;
frame.follow(({ look: chosen, who, chat }) => {
  // Its page takes that back when it goes, also when the session has ended
  if (document.title !== (chat ?? name)) document.title = chat ?? name;
  if ((who === "nobody") !== isOut) {
    isOut = !isOut;
    void chosenLook().then((puts) => locked?.({ puts, at: undefined }));
  }
  // Its file is gone after a deploy. The page that is loaded anew has the look
  if (chosen !== worn) {
    wear(chosen).catch(() => {
      router.anew();
    });
  }
});
// quickdraw-ui, to go with fields of many lines: Shift+Enter begins a new one there. Until then it does
// nothing, because whoever presses it isn't done yet, and doesn't want to send anything
document.addEventListener(
  "keydown",
  (event) => {
    if (event.key === "Enter" && event.shiftKey) event.stopPropagation();
  },
  { capture: true },
);
// Whatever is there belongs to whoever was signed in, so somebody else begins anew
let known: string | null | undefined;
connection.onHello(({ userId }) => {
  if (known !== undefined && known !== userId) location.reload();
  known = userId;
});
connection.open();
