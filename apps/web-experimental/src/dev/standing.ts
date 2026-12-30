// The pages of the app while one develops. For quickdraw-ui, each of them stays the same one, whatever becomes of its
// code. So everything on it stays as well: its state, the text in a field with its cursor, and how far somebody has
// scrolled.
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { Setter } from "@fitzzero/quickdraw-ui/engine";
import type { PageLook, Puts } from "../looks/look";
import type { Frame } from "../pages/frame";
import type { AnyPage, Shared } from "../pages/pages";
import type { Change } from "./changes";
import { type Values, begin, fromBefore, goesOn, store, valuesOf } from "./going-on";

interface File {
  readonly default: AnyPage;
  readonly look: PageLook;
}
type Load = () => Promise<File>;
/** A page as this file sees it. What is true there, only its own code knows. */
interface Loose {
  readonly tab: string | ((now: Values) => string);
  readonly skin?: (now: Values) => unknown;
  readonly start?: (now: Values, before: Values | undefined) => object;
  readonly follow?: (set: Setter<Values>, now: Values) => (() => void) | undefined;
  readonly show: (now: Values, set: Setter<Values>, step: Setter<Values>) => Filled | Loose;
}
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- quickdraw-ui knows no more of it either
const looseOf = ({ default: page }: File): Loose => page as unknown as Loose;

interface Standing {
  /** What quickdraw-ui knows as the page. */
  readonly page: Loose;
  /** Its newest file. */
  file: File;
  /** The code that runs. That's the one of an older file, as long as only drawings and looks are others. */
  code: Loose;
  /** The code with which its state has begun, how that was, and what was true around it. */
  begun: Loose | undefined;
  begins: Values;
  around: readonly string[];
  /** The page that stands in its place. */
  inside: Loose | undefined;
  /** As long as somebody is there. */
  set: Setter<Values> | undefined;
}

const nothing = (): void => undefined;
/** All that is true there right now. */
function nowOn({ set }: Standing): Values {
  let now: Values = {};
  set?.((all) => {
    now = all;
    return {};
  });
  return now;
}
/** Tries a page with what is true right now. It throws when that has a mistake. */
function rehearse({ tab, skin, show }: Loose, now: Values): void {
  if (typeof tab === "function") tab(now);
  skin?.(now);
  const shown = show(now, nothing, nothing);
  if (!("drawing" in shown)) rehearse(shown, { ...shown.start?.(now, undefined), ...now });
}

export class Standings {
  /** All that somebody has been to, by the way to its code. */
  private readonly all = new Map<Load, Promise<Standing>>();
  private there: Standing | undefined;
  private readonly kept = fromBefore();
  private times = 0;

  constructor(private readonly frame: Frame) {
    frame.set(this.kept?.around ?? {});
  }

  /** The same table, with pages that stay. */
  public table<T extends Readonly<Record<string, Load>>>(table: T): T {
    const all = Object.entries(table).map(([address, load]) => {
      const loads = async (): Promise<unknown> => {
        const coming = this.all.get(load) ?? load().then((file) => this.standingOf(file));
        this.all.set(load, coming);
        try {
          return { default: (await coming).page };
        } catch (error) {
          this.all.delete(load);
          throw error;
        }
      };
      return [address, loads] as const;
    });
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each of them says what the one in there does
    return Object.fromEntries(all) as T;
  }

  /**
   * Takes in the newest code of all pages, once the one that is there has tried it. When that goes wrong, it throws, and
   * nothing is another one. What comes back is for all pages: with other code, the one that is there begins its live
   * data anew. With another drawing or look, that goes on.
   */
  public async renew(change: Change, puts: Puts): Promise<Pick<Shared, "times">> {
    const all = await Promise.all(
      Array.from(this.all, async ([load, coming]) => [await coming, await load()] as const),
    );
    const isCode = [...change.values()].includes("code");
    const { there } = this;
    const file = all.find(([one]) => one === there)?.[1];
    if (there && file) {
      const [now, its] = [nowOn(there), looseOf(file)];
      const isOther = isCode && file !== there.file;
      const begins = valuesOf(isOther ? its.start?.(now, undefined) : undefined);
      const state = isOther ? goesOn(begins, this.stateIn(there, now)) : {};
      rehearse(its, { ...now, ...state, puts });
    }
    for (const [one, newest] of all) {
      if (isCode && one.file !== newest) one.code = looseOf(newest);
      one.file = newest;
    }
    return there && there.begun !== there.code ? { times: (this.times += 1) } : {};
  }
  /** The whole page loads anew. */
  public store(): void {
    const { there, frame } = this;
    // The next one can still begin with what the one before this has kept
    if (there === undefined) return;
    const around = { isFolded: frame.now.isFolded };
    store(there.begins, this.stateIn(there, nowOn(there)), { path: location.pathname, around });
  }

  /** What is the page's own there. */
  private stateIn({ around }: Standing, now: Values): Values {
    const isAround = (name: string): boolean =>
      name === "times" || name in this.frame.now || around.includes(name);
    return Object.fromEntries(Object.entries(now).filter(([name]) => !isAround(name)));
  }

  private standingOf(file: File): Standing {
    const code = looseOf(file);
    const inside: Loose = {
      get tab() {
        return own.inside?.tab ?? "";
      },
      skin: (now) => own.inside?.skin?.(now),
      start: (now, before) => own.inside?.start?.(now, before) ?? {},
      follow: (set, now) => {
        const { times: _ } = now;
        return own.inside?.follow?.(set, now);
      },
      show: (now, set, step) => (own.inside ?? code).show(now, set, step),
    };
    const page: Loose = {
      get tab() {
        return own.code.tab;
      },
      get skin() {
        return looseOf(own.file).skin ?? nothing;
      },
      start: (now, before) => {
        const state = own.code.start?.(now, before);
        [own.begun, own.begins, own.around] = [own.code, valuesOf(state), Object.keys(now)];
        return begin(state, this.there === undefined ? this.kept : undefined);
      },
      follow: (set, now) => {
        // Whoever takes this begins anew when it's another one
        const { times: _ } = now;
        [this.there, own.set] = [own, set];
        if (own.begun !== own.code) {
          own.begun = own.code;
          set((all) => {
            own.begins = valuesOf(own.code.start?.(all, undefined));
            return goesOn(own.begins, this.stateIn(own, all));
          });
        }
        const stop = own.code.follow?.(set, now);
        return () => {
          if (own.set === set) own.set = undefined;
          stop?.();
        };
      },
      show: (now, set, step) => {
        const shown = own.code.show(now, set, step);
        if ("drawing" in shown) return { ...shown, drawing: own.file.look.drawing };
        // The newest file has the same code, and in there that page has its newest drawing
        const newest = looseOf(own.file).show(now, set, step);
        if (!("drawing" in newest)) own.inside = newest;
        return inside;
      },
    };
    const own: Standing = {
      ...{ page, file, code, begun: undefined, begins: {}, around: [] },
      ...{ inside: undefined, set: undefined },
    };
    return own;
  }
}
