// How a page goes on when its code changes while somebody is on it (changes.ts). What one has typed there, and
// which dialog is open, stands in the state of its screen, so the new code begins with that. Only `bun run dev`
// needs this: whoever uses it asks for WATCHING first, and then a finished build has nothing of it.
import type { Screen, Setter } from "@fitzzero/quickdraw-ui/engine";
import type { PagePlace } from "@fitzzero/quickdraw-ui/web";
import type { PageLook } from "../looks/look";
import { DEV } from "../ours";
import type { Page } from "../pages/addresses";
import type { Around, Frame } from "../pages/frame";
import { inTab } from "../storage";

export type { Dev } from "./changes";

type Values = Readonly<Record<string, unknown>>;
const isPlain = (value: unknown): value is Values =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
const valuesOf = (state: object): Values =>
  Object.fromEntries(Object.entries<unknown>({ ...state }));

/** The values that go over to the next code. */
const only = (values: Values, goesOver: (value: unknown) => boolean): Values =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => goesOver(value)));
/** The same for a state, also one step further in, if that `isWhole`. */
function onlyIn(
  state: Values,
  goesOver: (value: unknown) => boolean,
  isWhole: (name: string, value: Values) => boolean = () => true,
): Values {
  const inside = Object.entries(state).flatMap(([name, value]) =>
    isPlain(value) && isWhole(name, value) ? [[name, only(value, goesOver)] as const] : [],
  );
  const own = only(state, (value) => !isPlain(value) && goesOver(value));
  return { ...own, ...Object.fromEntries(inside) };
}
const hasSameNames = (one: Values, other: Values): boolean =>
  Object.keys(one).sort().join() === Object.keys(other).sort().join();
/** Puts them into another state. Half of something never stands in the place of nothing. */
function into(state: Values, kept: Values): Values {
  const all = Object.entries(kept).flatMap(([name, value]) => {
    const own = state[name];
    if (!isPlain(value)) return [[name, value] as const];
    return isPlain(own) ? [[name, { ...own, ...value }] as const] : [];
  });
  return Object.fromEntries(all);
}

interface Kept {
  readonly state: Values;
  /** From here on, only when the page has loaded anew. */
  readonly path?: string;
  readonly around?: Partial<Around>;
  readonly place?: PagePlace | undefined;
}
const isKept = (one: unknown): one is Kept => isPlain(one) && isPlain(one.state);
/** From the page that was here before this one loaded, if that was for new code. */
function fromBefore(): Kept | undefined {
  const words = inTab.get(DEV.kept);
  inTab.remove(DEV.kept);
  const kept: unknown = JSON.parse(words ?? "null");
  return isKept(kept) && kept.path === location.pathname ? kept : undefined;
}

export class GoingOn {
  /** The state of the screen that is there, and the one that it begins with. */
  private now: Values = {};
  private begins: () => object = () => ({});
  /** What the next one begins with. */
  private kept = fromBefore();
  /** The same screen is only shown once more. */
  private isSame = false;
  private readonly screens = new WeakMap<object, unknown>();
  /** What the pages look like, by the way to their code. */
  private readonly looks = new Map<Page["load"], { from: PageLook; readonly now: PageLook }>();

  /** Where somebody was, for a document that doesn't keep that itself. */
  public readonly at = this.kept?.place;

  /** Not every document has a frame around its page. */
  constructor(private readonly frame?: Frame) {}

  /**
   * What this page looks like, for as long as its code is the same. `fresh` changes it. It's one of our own,
   * because a browser never runs the same file twice: whoever takes a change back gets the first one again, and
   * that has to be as it was.
   */
  public look(load: Page["load"], from: PageLook): PageLook {
    const known = this.looks.get(load);
    if (known?.from === from) return known.now;
    const now = { ...from };
    this.looks.set(load, { from, now });
    return now;
  }
  /**
   * Loads what all pages look like now that somebody has opened. What comes back puts that there, everywhere at
   * once. So nobody finds an old one who goes there later.
   */
  public async fresh(): Promise<() => void> {
    const all = [...this.looks].map(async ([load, one]) => [one, await load()] as const);
    const loaded = await Promise.all(all);
    return () => {
      for (const [one, { look }] of loaded) {
        one.from = look;
        // Also when it's the same drawing in another look: quickdraw-ui lets that glide, unless it's a new one
        Object.assign(one.now, { ...look, drawing: { ...look.drawing } });
      }
    };
  }

  /**
   * Only drawings and looks are others. `show` shows the same screen once more, and it goes on as if nothing had
   * been.
   */
  public again(show: () => void): void {
    this.isSame = true;
    try {
      show();
    } finally {
      this.isSame = false;
    }
  }
  /**
   * `show` begins a screen of new code. It gets all of the state but for what is on its way right now, such as
   * `isSaving`: the old code has asked for that, and nobody hears of the answer any more.
   */
  public anew(show: () => void): void {
    this.kept = { state: onlyIn(this.now, (value) => typeof value !== "boolean") };
    try {
      show();
    } catch (error) {
      // Its state can be another one now, in which that has no place. Then it begins without it
      // oxlint-disable-next-line no-console -- where a developer looks
      console.warn(error);
      show();
    }
  }
  /**
   * The whole page loads anew. Then live data comes anew as well. But what somebody has typed or opened is a word
   * in the state: that of a field, or which one is open. An object with other parts than at the beginning is an
   * answer from the server, and its words say nothing without the rest.
   */
  public store(place?: PagePlace): void {
    const { open = null, isFolded = false } = this.frame?.now ?? {};
    const begins = valuesOf(this.begins());
    const state = onlyIn(
      this.now,
      (value) => typeof value === "string",
      (name, value) => {
        const own = begins[name];
        return isPlain(own) && hasSameNames(own, value);
      },
    );
    const kept: Kept = { path: location.pathname, state, around: { open, isFolded }, place };
    inTab.set(DEV.kept, JSON.stringify(kept));
  }

  /** The same screen, with all of the above. */
  public screen<S extends object>(screen: Screen<S>, look: PageLook): Screen<S> {
    const known = this.screens.get(screen);
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- it was made for this very screen
    if (known !== undefined) return known as Screen<S>;
    let [now, stop, set]: [S | undefined, (() => void) | undefined, Setter<S>] = [
      ...([undefined, undefined, () => undefined] as const),
    ];
    // Rows and answers from the server hold on to this one, also when the screen is shown once more
    const steady: Setter<S> = (change) => {
      set(change);
    };
    const own: Screen<S> = {
      start: () => (this.isSame && now !== undefined ? now : screen.start()),
      follow: (next) => {
        set = next;
        if (!this.isSame) {
          const { state = {}, around = {} } = this.kept ?? {};
          this.kept = undefined;
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- another version of the same state
          set((its) => into(valuesOf(its), state) as Partial<S>);
          // What comes from the server counts more, and it can be there right now
          stop = screen.follow?.(steady);
          this.frame?.set(around);
        }
        return () => {
          if (!this.isSame) stop?.();
        };
      },
      show: (its) => {
        now = its;
        const { around: _, ...values } = valuesOf(its);
        [this.now, this.begins] = [values, screen.start];
        return { ...screen.show(its, steady), drawing: look.drawing };
      },
    };
    this.screens.set(screen, own);
    return own;
  }
}
