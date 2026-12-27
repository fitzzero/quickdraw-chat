// Where somebody was on each page of this tab, for when they come back: by the number of its entry
// in the browser's history, which stands in that entry itself.

const KEPT = "quickdraw-places";
const isKept = (one: unknown): one is [entry: number, place: unknown] =>
  Array.isArray(one) && one.length === 2 && typeof one[0] === "number";

export class Places {
  private readonly all = new Map<number, unknown>();

  /** Those from before this page was loaded again. */
  constructor() {
    const kept: unknown = JSON.parse(sessionStorage.getItem(KEPT) ?? "[]");
    for (const one of Array.isArray(kept) ? kept : []) {
      if (isKept(one)) this.all.set(...one);
    }
  }

  /** The number of the entry that somebody is at. One that has none yet gets the next one. */
  public now(): number {
    const state: unknown = history.state;
    const isKnown = typeof state === "object" && state !== null && "entry" in state;
    if (isKnown && typeof state.entry === "number") return state.entry;
    const entry = Math.max(0, ...this.all.keys()) + 1;
    history.replaceState({ entry }, "");
    // So that the one after it gets another number
    this.all.set(entry, undefined);
    return entry;
  }

  public keep(entry: number, place: unknown): void {
    this.all.set(entry, place);
  }
  public of(entry: number): unknown {
    return this.all.get(entry);
  }
  public store(): void {
    sessionStorage.setItem(KEPT, JSON.stringify([...this.all]));
  }
}
