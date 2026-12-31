// What goes over when the code changes while somebody is on a page (changes.ts). What one has typed there, and
// which dialog is open, stands in the state of the page, so the next code begins with that. Only `bun run dev`
// needs this: whoever uses it asks for WATCHING first, and then a finished build has nothing of it.
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import type { PagePlace } from "@fitzzero/quickdraw-ui/web";
import { DEV } from "../ours";
import type { Around } from "../pages/frame";
import { inTab } from "../storage";

export type { Dev } from "./changes";

export type Values = Readonly<Record<string, unknown>>;
const isPlain = (value: unknown): value is Values =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;
export const valuesOf = (state: object = {}): Values =>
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
  return { ...state, ...Object.fromEntries(all) };
}

/**
 * The state with which new code goes on, on the page that stays: how that one `begins`, with all of the state before it but for what
 * is on its way right now, such as `isSaving`. The old code has asked for that, and nobody hears of the answer any more.
 */
export const goesOn = (begins: Values, before: Values): Values => ({
  ...Object.fromEntries(Object.keys(before).map((name) => [name, undefined])),
  ...into(
    begins,
    onlyIn(before, (value) => typeof value !== "boolean"),
  ),
});

interface Kept {
  readonly path: string;
  readonly state: Values;
  readonly around?: Partial<Around>;
  readonly place?: PagePlace | undefined;
}
const isKept = (one: unknown): one is Kept => isPlain(one) && isPlain(one["state"]);
/**
 * The whole page loads anew. Then live data comes anew as well. But what somebody has typed or opened is a word
 * in the state: that of a field, or which one is open. An object with other parts than at the beginning is an
 * answer from the server, and its words say nothing without the rest.
 */
export function store(begins: Values, now: Values, more: Omit<Kept, "state">): void {
  const state = onlyIn(
    now,
    (value) => typeof value === "string",
    (name, value) => {
      const own = begins[name];
      return isPlain(own) && hasSameNames(own, value);
    },
  );
  inTab.set(DEV.kept, JSON.stringify({ ...more, state } satisfies Kept));
}
/** From the page that was here before this one loaded, if that was for new code. */
export function fromBefore(): Kept | undefined {
  const kept: unknown = JSON.parse(inTab.get(DEV.kept) ?? "null");
  return isKept(kept) && kept.path === location.pathname ? kept : undefined;
}
/** A page has begun with that, so no other one does. */
export function begin(state: object | undefined, kept: Kept | undefined): Values {
  inTab.remove(DEV.kept);
  return into(valuesOf(state), kept?.state ?? {});
}

/** A page that is a screen of its own. It always loads anew, because all of its code begins with it. */
export class GoingOn<S extends object> {
  private readonly kept = fromBefore();
  private begins: Values = {};
  private now: Values = {};
  public readonly screen: Screen<S>;
  /** Where somebody was. */
  public readonly at = this.kept?.place;

  constructor(screen: Screen<S>) {
    this.screen = {
      ...screen,
      start: () => {
        const own = screen.start();
        this.begins = valuesOf(own);
        return { ...own, ...begin(own, this.kept) };
      },
      show: (its, set) => {
        this.now = valuesOf(its);
        return screen.show(its, set);
      },
    };
  }
  public store(place: PagePlace | undefined): void {
    store(this.begins, this.now, { path: location.pathname, place });
  }
}
