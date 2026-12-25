/**
 * RecentDelays: the delays of the last while, and the one that a share of
 * them stays within. A sorted copy answers it at once (the clock asks once a
 * display frame) and takes one insert and one removal per snapshot.
 */
export class RecentDelays {
  private readonly arrivals: { atMs: number; delayMs: number }[] = [];
  /** The same delays, the shortest first. */
  private readonly sorted: number[] = [];

  constructor(private readonly memoryMs: number) {}

  public add(atMs: number, delayMs: number): void {
    this.arrivals.push({ atMs, delayMs });
    this.sorted.splice(this.placeOf(delayMs), 0, delayMs);
    while ((this.arrivals[0]?.atMs ?? Infinity) < atMs - this.memoryMs) {
      const old = this.arrivals.shift();
      if (old) this.sorted.splice(this.placeOf(old.delayMs), 1);
    }
  }

  /** The delay that `share` of them stay within (Infinity before the first one). */
  public within(share: number): number {
    return this.sorted[Math.floor(share * this.sorted.length)] ?? Infinity;
  }

  public clear(): void {
    this.arrivals.length = 0;
    this.sorted.length = 0;
  }

  /** The first place whose delay isn't shorter than `delayMs`. */
  private placeOf(delayMs: number): number {
    let from = 0;
    let to = this.sorted.length;
    while (from < to) {
      const middle = (from + to) >> 1;
      if ((this.sorted[middle] ?? Infinity) < delayMs) from = middle + 1;
      else to = middle;
    }
    return from;
  }
}
