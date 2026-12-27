// Where somebody was on each page of this tab, for when they come back: by the id of its entry in
// the browser's history, which stands in that entry itself.
import { newId } from "@fitzzero/quickdraw-core/client/core";
import { inTab } from "./storage";

const KEPT = "quickdraw-places";
/** What somebody else has written there is no place, and then a page begins at its beginning. */
const isKept = <Place>(one: unknown): one is [entry: string, place: Place] =>
  Array.isArray(one) && typeof one[0] === "string" && typeof one[1] === "object" && one[1] !== null;
function listIn(words: string): readonly unknown[] {
  try {
    const list: unknown = JSON.parse(words);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export class Places<Place> {
  private readonly all = new Map<string, Place | undefined>();

  /** Those from before this page was loaded again. */
  constructor() {
    for (const one of listIn(inTab.get(KEPT) ?? "")) {
      if (isKept<Place>(one)) this.all.set(...one);
    }
  }

  /**
   * The entry that somebody is at. One that has no id yet gets one that never comes twice, also when
   * the browser keeps nothing.
   */
  public now(): string {
    const state: unknown = history.state;
    const isKnown = typeof state === "object" && state !== null && "entry" in state;
    if (isKnown && typeof state.entry === "string") return state.entry;
    const entry = newId();
    history.replaceState({ entry }, "");
    return entry;
  }

  public keep(entry: string, place: Place | undefined): void {
    this.all.set(entry, place);
  }
  public of(entry: string): Place | undefined {
    return this.all.get(entry);
  }
  public store(): void {
    inTab.set(KEPT, JSON.stringify([...this.all]));
  }
}
