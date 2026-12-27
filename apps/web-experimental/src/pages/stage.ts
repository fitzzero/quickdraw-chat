// The place in which the pages run, one after the other. The build has written the first one there
// already (written.ts), so somebody sees that before this script has come.
import { watch } from "@fitzzero/quickdraw-ui/checks";
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import { type Place, type Playing, play } from "@fitzzero/quickdraw-ui/web";
import type { PageLook, Puts } from "../looks/look";
import { type Framed, fileOf } from "./addresses";
import { firstOf } from "./first";
import type { Frame } from "./frame";

/** scripts/build.ts writes in here whether `bun run dev` made this. */
declare const WATCHING: boolean;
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

/**
 * Somebody can be quicker than this script: they have typed something by now, or pressed a button. The
 * HTML remembers which one was the last (scripts/written.ts). The page hears of it once it runs.
 */
function whatWasDoneIn(written: HTMLElement): () => void {
  const fields = [...written.querySelectorAll("input")].filter(({ value }) => value !== "");
  const typed = fields.map((field) => [field, field.value] as const);
  const pressed = written.querySelector<HTMLElement>("[data-early]");
  return () => {
    for (const [field, words] of typed) {
      field.value = words;
      field.dispatchEvent(new Event("input", { bubbles: true }));
    }
    pressed?.removeAttribute("data-early");
    pressed?.click();
  };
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
    if (written) {
      const goOn = whatWasDoneIn(written);
      this.playing = play(written, this.beginning(screen), { skin, checks });
      // Then the next picture shows whatever has come since
      this.frame.set({});
      goOn();
    } else {
      for (const sheet of document.querySelectorAll("style[data-qd]")) sheet.remove();
      this.root.replaceChildren();
      this.playing = play(this.root, screen, { skin, checks });
    }
    // Whoever has chosen another look has the style sheets of that by now
    document.querySelector("#look")?.remove();
    // Somebody has loaded the page again, or comes back to it from the home page
    if (at !== undefined) this.playing.show(screen, { at });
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
    const { path, isPhone, across, look } = this.frame.now;
    let first: Filled | undefined = firstOf(screen, { path, isPhone, across, look });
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
   * The element of what the build has written for this page and this window. A script in the HTML has
   * taken those for other windows away. An address with a question behind it can say more, and the
   * build knew nothing of that.
   */
  private takeWritten(path: string | undefined): HTMLElement | undefined {
    const found = this.root.querySelector<HTMLElement>(":scope > [data-in]");
    const isIt = path !== undefined && this.root.dataset.file === fileOf(path);
    const isNow = isIt && location.search === "" && matchMedia(found?.dataset.in ?? "").matches;
    if (found === null || !isNow) return undefined;
    delete found.dataset.for;
    delete found.dataset.in;
    // From now on, it's the script that asks how wide the window is
    for (const sheet of document.querySelectorAll<HTMLStyleElement>("style[data-media]")) {
      const windows = sheet.media.replace(/ and \(prefers-color-scheme:\w+\)$/u, "");
      if (matchMedia(windows).matches) sheet.media = sheet.dataset.media ?? "";
      else sheet.remove();
    }
    return found;
  }
}
