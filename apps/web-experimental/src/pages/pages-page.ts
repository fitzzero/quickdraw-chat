// All pages of the app that stand in one frame. There's one line to the server for all of them. The code
// of each comes when somebody goes there.
import type { PagePlace } from "@fitzzero/quickdraw-ui/web";
import { connect, find } from "../app";
import { type Dev, GoingOn } from "../dev/going-on";
import { Router } from "../go";
import { Worn } from "../looks/worn";
import { isStandardChosen } from "../ours";
import { type Page, SIGNED_OUT, isDrawn, ownAt, pageAt } from "./addresses";
import { frameOn } from "./awaited";
import { type Coming, Stage } from "./stage";
import { WINDOWS } from "./windows";

/** scripts/parts.ts writes the standard app's addresses in here. */
declare const ADDRESSES: readonly string[];
/** It writes this one into the HTML. */
declare function comeAgain(): Promise<void>;
/** Whether `bun run dev` made this. Then the HTML has the other one, too (../dev/changes.ts). */
declare const WATCHING: boolean;
declare const dev: Dev;

const connection = connect();
const frame = frameOn(connection);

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
const wornNow = (): Worn =>
  new Worn((now) => {
    frame.set(now);
  });
let worn = wornNow();
frame.set(worn.now);
const going = WATCHING ? new GoingOn(frame) : undefined;

/** Without a slash at its end. */
const pathOf = ({ pathname }: URL): string =>
  pathname.replace(/^\/+/, "/").replace(/(?<=.)\/$/, "") || "/";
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
  const { look, open: opens } = await load();
  const own = WATCHING && going ? going.look(load, look) : look;
  const shows = opens({ path, connection, frame, go });
  return (coming) => {
    shows((screen) => {
      const its = WATCHING && going ? going.screen(screen, own) : screen;
      stage.show(its, { own, path: isOwn ? path : undefined }, coming);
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

const router = new Router<PagePlace>({
  isOurs: (address) => isDrawn(pathOf(address), ADDRESSES),
  load: async (address) => {
    const path = pathOf(address);
    const next = pageAt(path);
    const come = async () => {
      const draw = await (opened.get(path) ?? open(path, next));
      // Only now, because somebody can choose another look while the page is on its way
      return { draw, puts: await worn.puts() };
    };
    const both = await come().catch(whenMissing);
    if (both === undefined) return undefined;
    const { draw, puts } = both;
    opened.set(path, draw);
    return {
      show: (at) => {
        name = next.title;
        // A phone shares this address, and the HTML has the one of the page that was loaded
        document.querySelector("link[rel=canonical]")?.setAttribute("href", path);
        frame.set({ path, open: null, chat: next.chat });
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
  router.go(new URL(path, location.origin));
}
router.start();
if (WATCHING && going) {
  dev.leave = () => {
    going.store();
  };
  const fileOf = (path: string): string => `src/pages/${ownAt(path)?.file ?? "nowhere"}-screen.ts`;
  // When the new code can't begin, this throws, and the page stays as it is
  dev.goOn = async (change) => {
    if ([...change.keys()].some((file) => file.startsWith("src/looks/"))) worn = wornNow();
    const { path } = frame.now;
    const isOther = (at: string): boolean => change.get(fileOf(at)) === "code";
    for (const one of opened.keys()) if (one !== path && isOther(one)) opened.delete(one);
    // In the place of a private page, somebody can see that one has to sign in
    const isNew = isOther(path) || isOther("");
    const [draw, puts, freshen] = await Promise.all([
      isNew ? open(path, pageAt(path)) : opened.get(path),
      worn.puts(),
      going.fresh(),
    ]);
    freshen();
    if (path !== frame.now.path) {
      // Somebody has gone on meanwhile, and that page needs the same
      await dev.goOn?.(change);
    } else if (draw !== undefined) {
      opened.set(path, draw);
      if (locked) locked = draw;
      const show = (): void => {
        draw({ puts, at: "here" });
      };
      if (isNew) going.anew(show);
      else going.again(show);
    }
  };
}
/** Somebody has signed out, here or elsewhere. */
let isOut = false;
frame.follow((around) => {
  const { who, chat } = around;
  // Its page takes that back when it goes, also when the session has ended
  if (document.title !== (chat ?? name)) document.title = chat ?? name;
  if ((who === "nobody") !== isOut) {
    isOut = !isOut;
    void worn.puts().then((puts) => locked?.({ puts, at: undefined }));
  }
  const wear = (puts: Coming["puts"]): void => {
    stage.wear(puts);
  };
  // The file of a look is gone after a deploy. The page that is loaded anew has it
  worn.change(around, wear).catch(() => {
    router.anew();
  });
});
// The browser can bring a page back just as it was, and somebody may have chosen the standard app since
window.addEventListener("pageshow", ({ persisted }) => {
  if (persisted && isStandardChosen()) location.reload();
});
// Whatever is there belongs to whoever was signed in, so somebody else begins anew
let known: string | null | undefined;
connection.onHello(({ userId }) => {
  if (known !== undefined && known !== userId) location.reload();
  known = userId;
});
connection.open();
