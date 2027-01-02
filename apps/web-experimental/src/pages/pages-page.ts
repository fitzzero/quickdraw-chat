// The script of all pages: which look they wear, who is here, and which links lead out of the app.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import type { Skin } from "@fitzzero/quickdraw-ui/skin";
import type { Playing } from "@fitzzero/quickdraw-ui/web";
import { SIGN_IN_AT, comeBackHere, find } from "../app";
import type { Dev } from "../dev/changes";
import type { Standings } from "../dev/standing";
import type { PageLook } from "../looks/look";
import { type Wear, Worn } from "../looks/worn";
import { isStandardChosen } from "../ours";
import { app, connection, engine, frame, pageAt, standings } from "./pages";
import { beginningIn } from "./written-here";

/** scripts/parts.ts writes this one into the HTML. */
declare function comeAgain(): Promise<void>;
/** And in here, whether `bun run dev` made this. Then the HTML has the other one, too (../dev/changes.ts). */
declare const WATCHING: boolean;
declare const dev: Dev;

const wornNow = (): Worn =>
  new Worn((now) => {
    frame.set(now);
  });
let worn = wornNow();
frame.set(worn.now);
/** What the page wears that is there. */
let skin: Skin | undefined;
/** The page, once it has begun. */
let playing: Pick<Playing, "wear"> | undefined;
const wear: Wear = (puts, from) => {
  let place = from;
  // quickdraw-ui asks for it before it opens a page, and once more as it does
  const known = new WeakMap<PageLook, Skin>();
  app.set(() => ({
    look: frame.now.look,
    puts: (page) => {
      const own = known.get(page) ?? puts(page);
      known.set(page, own);
      skin = own;
      // As soon as quickdraw-ui has asked for this, it puts that on by itself, all of it at the same time. So a wave has
      // to begin right before that, and only once — unless another page or look has replaced `skin` before it runs
      if (place) {
        const wave = { from: place };
        queueMicrotask(() => {
          if (skin === own) playing?.wear(own, wave);
        });
      }
      place = undefined;
      return own;
    },
  }));
};
frame.follow((around) => {
  // The file of a look is gone after a deploy. The page that is loaded anew has it
  worn.change(around, wear).catch(app.reload);
});

/** While one develops. Until the page has begun, each change loads it anew. */
function goOnWithNewCode(all: Standings): void {
  dev.leave = () => {
    all.store();
  };
  dev.goOn = async (change) => {
    const isLook = [...change.keys()].some((file) => file.startsWith("src/looks/"));
    const next = isLook ? wornNow() : worn;
    const puts = await next.puts();
    // When the new code can't begin, this throws, and the page stays as it is
    const news = await all.renew(change, puts);
    worn = next;
    app.set(() => news);
    wear(puts);
  };
}

/** Tells every page what the frame knows. */
const hear = (): void => {
  app.set(() => frame.now);
};
/** Shows the page of this address once its code is there, and quickdraw-ui all others after it. */
async function begin(): Promise<void> {
  const root = find("#page", HTMLElement);
  const { element, then } = beginningIn(root);
  const checks = WATCHING
    ? watch((what) => {
        // oxlint-disable-next-line no-console -- where a developer looks
        console.warn(what);
      })
    : undefined;
  try {
    const page = await app.play(element, { checks, onDrawn: engine.turn });
    playing = page;
    engine.redraw = page.redraw;
    then(page, hear, () => {
      if (skin) page.wear(skin);
    });
    frame.follow(hear);
    if (WATCHING && standings) goOnWithNewCode(standings);
  } catch (error) {
    const line = document.createElement("p");
    line.textContent = "This page didn't start.";
    root.replaceChildren(line);
    throw error;
  }
}
// When that code doesn't come, quickdraw-ui asks once more, and loads the page again until it does
const code = pageAt(location.pathname)
  ?.load()
  .catch(() => undefined);
Promise.all([worn.puts(), code]).then(
  ([puts]) => {
    wear(puts);
    return begin();
  },
  () => comeAgain(),
);

/** A press that a browser takes for "open it here". */
const isPlain = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean =>
  button === 0 && !metaKey && !ctrlKey && !shiftKey && !altKey;
// This has to hear of a press before quickdraw-ui goes to another page
window.addEventListener(
  "click",
  (event) => {
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (link === null || !isPlain(event)) return;
    if (link.pathname === SIGN_IN_AT) comeBackHere();
    if (link.origin === location.origin) return;
    // Another site opens beside this one
    event.preventDefault();
    window.open(link.href, "_blank", "noopener");
  },
  { capture: true },
);
// The browser can bring a page back just as it was, and somebody may have chosen the standard app since
window.addEventListener("pageshow", ({ persisted }) => {
  if (persisted && isStandardChosen()) location.reload();
});
connection.open();
