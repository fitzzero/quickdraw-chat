// From page to page without loading: the links, and Back and forward. What stands at an address, this
// hears from whoever has the pages.
import { SIGN_IN_AT, comeBackHere } from "./app";
import { Places } from "./places";

/** A page whose code has come. */
interface Loaded<Place> {
  /** `at` is where somebody was on it when they went on. Without that, it begins at its beginning. */
  readonly show: (at: Place | undefined) => void;
}
/** Whoever has the pages. A place is plain data, because the browser keeps it. */
export interface Way<Place> {
  /** Whether the script that runs here also draws the page at this address. */
  readonly isOurs: (address: URL) => boolean;
  /** Nothing, when one of its files doesn't come. */
  readonly load: (address: URL) => Promise<Loaded<Place> | undefined>;
  /** Where somebody is on the page right now: how far it's scrolled, and what has the focus. */
  readonly place: () => Place | undefined;
  /** The next page has to wait until the web server is back, or that's over. */
  readonly waits: (isWaiting: boolean) => void;
  /** Loads this page again once the server has all of its files (scripts/build.ts). */
  readonly comeAgain: () => void;
}

/** How long to wait before asking a web server again that isn't there, and for its answer. */
const [PAUSE, PATIENCE] = [2_000, 8_000];
const pause = (): Promise<void> =>
  new Promise((go) => {
    setTimeout(go, PAUSE);
  });

/** A press that a browser takes for "open it here". */
const isPlain = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean =>
  button === 0 && !metaKey && !ctrlKey && !shiftKey && !altKey;

export class Router<Place> {
  private readonly places = new Places<Place>();
  /** The entry in the history whose page is there. */
  private shown: string | undefined;
  /** Counts where somebody wanted to go. Only the last one counts. */
  private wanted = 0;

  constructor(private readonly way: Way<Place>) {}

  public start(): void {
    history.scrollRestoration = "manual";
    window.addEventListener("click", (event) => {
      this.press(event);
    });
    window.addEventListener("popstate", () => {
      const address = new URL(location.href);
      // The standard app has made this entry, before somebody changed over to this one
      if (this.way.isOurs(address)) void this.arrive(address, false);
      else location.reload();
    });
    window.addEventListener("pagehide", () => {
      this.leave();
      this.places.store();
    });
    void this.arrive(new URL(location.href), false);
  }

  /** Goes to a page of this script, as a press on a link does. */
  public go(address: URL): void {
    void this.arrive(address, true);
  }

  /** Loads the page that is there for real, once the web server answers. */
  public anew(): void {
    this.wanted += 1;
    void this.loadAnew(new URL(location.href), this.wanted);
  }

  private press(event: MouseEvent): void {
    const link = event.composedPath().find((one) => one instanceof HTMLAnchorElement);
    if (link === undefined || event.defaultPrevented || !isPlain(event)) return;
    const address = new URL(link.href);
    if (address.origin !== location.origin) {
      event.preventDefault();
      window.open(address, "_blank", "noopener");
      return;
    }
    if (address.pathname.endsWith(SIGN_IN_AT)) comeBackHere();
    if (!this.way.isOurs(address)) return;
    event.preventDefault();
    void this.arrive(address, true);
  }

  /** Keeps where somebody is on the page that is there. */
  private leave(): void {
    if (this.shown !== undefined) this.places.keep(this.shown, this.way.place());
  }

  /** `isPressed`: somebody has pressed a link, so it begins at its beginning. */
  private async arrive(address: URL, isPressed: boolean): Promise<void> {
    this.wanted += 1;
    const { wanted } = this;
    this.way.waits(false);
    const page = await this.way.load(address);
    if (wanted !== this.wanted) return;
    if (page === undefined) {
      if (this.shown === undefined) this.way.comeAgain();
      else await this.loadAnew(address, wanted);
      return;
    }
    this.leave();
    if (isPressed && address.href !== location.href) history.pushState(null, "", address);
    const entry = this.places.now();
    this.shown = entry;
    page.show(isPressed ? undefined : this.places.of(entry));
  }

  /**
   * The code of a page didn't come. A new version has other files, so the address is loaded for
   * real. But only a server that answers may take away the page that is there.
   */
  private async loadAnew(address: URL, wanted: number): Promise<void> {
    while (wanted === this.wanted) {
      const signal = AbortSignal.timeout(PATIENCE);
      const isThere = await fetch(address, { cache: "reload", signal }).then(
        // An address that no page has is there, too
        ({ ok, status }) => ok || status === 404,
        () => false,
      );
      if (wanted !== this.wanted) return;
      if (isThere) {
        if (address.href === location.href) location.reload();
        else location.assign(address);
        return;
      }
      this.way.waits(true);
      await pause();
    }
  }
}
