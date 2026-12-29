// The place in which the pages run, one after the other. The build has written the first one there
// already (written.ts), so somebody sees that before this script has come.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { type PagePlace, type Playing, play } from "@fitzzero/quickdraw-ui/web";
import type { PageLook, Puts } from "../looks/look";
import { type Framed, ownAt } from "./addresses";
import { firstOf } from "./first";
import type { Frame } from "./frame";

/** scripts/parts.ts writes in here whether `bun run dev` made this, and which build it is. */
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
  /** "here": while one develops, the page that is there gets new code, and stays as it is (../dev/going-on.ts). */
  readonly at: PagePlace | "here" | undefined;
}
/** Which page it is. Without a path, it's one that stands in the place of another one. */
export interface Shown {
  readonly own: PageLook;
  readonly path: string | undefined;
}

/**
 * Whoever is quicker than this script can have pressed a button by now, or Enter in a field. The HTML
 * remembers the last button and that field (scripts/written.ts), and the page hears of both now. What
 * somebody has typed, quickdraw-ui tells it.
 */
function catchUp(page: HTMLElement): void {
  const pressed = page.querySelector<HTMLElement>("[data-early]");
  pressed?.removeAttribute("data-early");
  pressed?.click();
  const field = page.querySelector("[data-entered]");
  field?.removeAttribute("data-entered");
  // Those words come right after this, and Enter belongs behind them
  queueMicrotask(() => {
    field?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

/** The style sheets of the first picture only know what one sees there (written.ts). */
function removeFirst(): void {
  for (const sheet of document.querySelectorAll("[data-first]")) {
    if (sheet !== document.documentElement) sheet.remove();
  }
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

  public show<S extends Framed>(screen: Screen<S>, shown: Shown, coming: Coming): void {
    const skin = coming.puts(shown.own);
    this.page = shown.own;
    if (WATCHING && this.playing && coming.at === "here") {
      this.playing.show(screen, { skin, to: (path) => path });
      return;
    }
    const at = coming.at === "here" ? undefined : coming.at;
    if (this.playing) {
      this.playing.show(screen, { skin, at: at ?? "start" });
      return;
    }
    const written = this.takeWritten(shown.path);
    if (written) {
      this.playing = play(written, this.beginning(screen), { skin, checks, at });
      // By now, the page has style sheets with all that it can ever show
      removeFirst();
      // Then the next picture shows whatever has come since
      this.frame.set({});
      catchUp(written);
    } else {
      removeFirst();
      this.root.replaceChildren();
      this.playing = play(this.root, screen, { skin, checks, at });
    }
  }

  /** Puts another look on the page that is there. */
  public wear(puts: Puts): void {
    if (this.page) this.playing?.wear(puts(this.page));
  }

  public place(): PagePlace | undefined {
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
