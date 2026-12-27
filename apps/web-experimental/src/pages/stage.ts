// The place in which the pages run, one after the other. The build has written the first one there
// already (written.ts), so somebody sees that before this script has come.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { type Place, type Playing, play } from "@fitzzero/quickdraw-ui/web";
import type { PageLook, Puts } from "../looks/look";
import { type Framed, ownAt } from "./addresses";
import { firstOf } from "./first";
import type { Frame } from "./frame";

/** scripts/build.ts writes in here whether `bun run dev` made this, and which build it is. */
declare const WATCHING: boolean;
declare const BUILT: string;
const checks = WATCHING
  ? watch((what) => {
      // oxlint-disable-next-line no-console -- where a developer looks
      console.warn(what);
    })
  : undefined;

/** How a page comes: in which look, and where somebody was on it when they went on. */
export interface Coming {
  readonly puts: Puts;
  readonly at: Place | undefined;
}
/** Which page it is. Without a path, it's one that stands in the place of another one. */
export interface Shown {
  readonly own: PageLook;
  readonly path: string | undefined;
}

const fieldsIn = (page: HTMLElement): (HTMLInputElement | HTMLTextAreaElement)[] => [
  ...page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea"),
];
/** Somebody has scrolled, typed or pressed something since the HTML came, or stands in a field. */
function isAtWork(page: HTMLElement, { top }: DOMStringMap): boolean {
  const view = page.querySelector("main > .v");
  return (
    (view !== null && String(view.scrollTop) !== top) ||
    fieldsIn(page).some(({ value }) => value !== "") ||
    page.querySelector("[data-early]") !== null ||
    page.contains(document.activeElement)
  );
}
/**
 * Whoever is quicker than this script has typed something by now, or pressed a button. The HTML remembers
 * which one was the last (scripts/written.ts). The page hears of it now.
 */
function catchUp(page: HTMLElement): void {
  for (const field of fieldsIn(page)) {
    if (field.value !== "") field.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const pressed = page.querySelector<HTMLElement>("[data-early]");
  pressed?.removeAttribute("data-early");
  pressed?.click();
}

export class Stage {
  private playing: Playing | undefined;
  private page: PageLook | undefined;

  constructor(
    private readonly root: HTMLElement,
    private readonly frame: Frame,
  ) {}

  public get hasBegun(): boolean {
    return this.playing !== undefined;
  }

  public show<S extends Framed>(screen: Screen<S>, shown: Shown, { puts, at }: Coming): void {
    const skin = puts(shown.own);
    this.page = shown.own;
    if (this.playing) {
      this.playing.show(screen, { skin, at: at ?? "start" });
      return;
    }
    const written = this.takeWritten(shown.path);
    const isBusy = written !== undefined && isAtWork(written, this.root.dataset);
    if (written) {
      this.playing = play(written, this.beginning(screen), { skin, checks });
      // Then the next picture shows whatever has come since
      this.frame.set({});
      catchUp(written);
    } else {
      for (const sheet of document.querySelectorAll("style[data-qd]")) sheet.remove();
      this.root.replaceChildren();
      this.playing = play(this.root, screen, { skin, checks });
    }
    // Whoever has chosen another look has the style sheets of that by now
    document.querySelector("#look")?.remove();
    // Somebody has loaded the page again, or comes back to it from the home page. quickdraw-ui, to go with
    // a later version: `play` goes there itself, begins nothing anew for that, and sends nobody back
    if (at !== undefined && !isBusy) this.playing.show(screen, { at });
  }

  /** Puts another look on the page that is there. */
  public wear(puts: Puts): void {
    if (this.page) this.playing?.wear(puts(this.page));
  }

  public place(): Place | undefined {
    return this.playing?.place();
  }

  /** In the place of a page that couldn't begin. */
  public say(words: string): void {
    const line = document.createElement("p");
    line.textContent = words;
    this.root.replaceChildren(line);
  }

  /** The same screen, but its first picture says what the build has written, whatever has come by now. */
  private beginning<S extends Framed>(screen: Screen<S>): Screen<S> {
    const { path, isPhone, across, look, awaited, chat } = this.frame.now;
    const known = { path, isPhone, across, look, awaited, chat };
    let first: Filled | undefined = firstOf(screen, known);
    return {
      ...screen,
      show: (now, set) => {
        const shown = first ?? screen.show(now, set);
        first = undefined;
        return shown;
      },
    };
  }

  /**
   * The element of what the build has written for this page and this window: a script in the HTML has
   * taken the right one. During a deploy, the HTML can be from another build than this script.
   */
  private takeWritten(path: string | undefined): HTMLElement | undefined {
    const found = this.root.querySelector<HTMLElement>(":scope > div[data-in]");
    const { file, built } = this.root.dataset;
    const own = path === undefined ? undefined : ownAt(path);
    const isIt = own !== undefined && own.file === file && built === BUILT;
    const isAsked = own?.readsQuestion === true && location.search !== "";
    const isNow = isIt && !isAsked && matchMedia(found?.dataset.in ?? "").matches;
    if (found === null || !isNow) return undefined;
    delete found.dataset.for;
    delete found.dataset.in;
    return found;
  }
}
