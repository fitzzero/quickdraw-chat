// Where somebody was on each page of this tab, for when they come back: by the number of its entry
// in the browser's history, which stands in that entry itself.
import { inTab } from "./storage";

const KEPT = "quickdraw-places";
/** What somebody else has written there is no place, and then a page begins at its beginning. */
const isKept = <Place>(one: unknown): one is [entry: number, place: Place] =>
  Array.isArray(one) && typeof one[0] === "number" && typeof one[1] === "object" && one[1] !== null;
function listIn(words: string): readonly unknown[] {
  try {
    const list: unknown = JSON.parse(words);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export class Places<Place> {
  private readonly all = new Map<number, Place | undefined>();

  /** Those from before this page was loaded again. */
  constructor() {
    for (const one of listIn(inTab.get(KEPT) ?? "")) {
      if (isKept<Place>(one)) this.all.set(...one);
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

  public keep(entry: number, place: Place | undefined): void {
    this.all.set(entry, place);
  }
  public of(entry: number): Place | undefined {
    return this.all.get(entry);
  }
  public store(): void {
    inTab.set(KEPT, JSON.stringify([...this.all]));
  }
}
