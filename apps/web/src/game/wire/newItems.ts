/**
 * Reads what `holdStream` shows, a list that grows, as a game takes it: each
 * item once, oldest first. A list that still holds the last item handled is
 * news from there on; one that no longer does (a new seed replaced it: a
 * refresh, a reconnect, a new link to a party's host) is news as a whole.
 */

import type { StreamHolding } from "@fitzzero/quickdraw-core/client/core";

export class NewItems<Item extends object> {
  private last: Item | undefined;

  constructor(private readonly onItem: (item: Item) => void) {}

  /** Hands on what the list has beyond the last item handled. */
  public take(items: readonly Item[]): void {
    const at = this.last === undefined ? -1 : items.lastIndexOf(this.last);
    // An empty list (no connection yet) brings nothing, and the next may
    // still hold what was handled
    this.last = items.at(-1) ?? this.last;
    for (const item of items.slice(at + 1)) this.onItem(item);
  }

  /**
   * Starts from the world now on a feed just held. One that somebody held
   * already shows a seed from back then, or none any more, and every tick
   * since: skips those, and asks for a new seed.
   */
  public startFresh(feed: StreamHolding<Item>): void {
    const { items, isLoading } = feed.current();
    if (isLoading) return;
    this.last = items.at(-1);
    void feed.refresh();
  }
}
