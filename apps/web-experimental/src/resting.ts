// What somebody has left goes on listening for a while, so whoever comes back finds all of it at once,
// with the news in it. It's only for the last few, or a page that is open all day would listen to
// everything that was ever opened there.
export class Resting {
  /** How each of them ends, and the one that was left last stands last. */
  private readonly all = new Map<string, () => void>();

  constructor(private readonly most: number) {}

  /** `end` is called once so many others were left after this one, and nobody has come back. */
  public leave(id: string, end: () => void): void {
    this.all.set(id, end);
    if (this.all.size <= this.most) return;
    for (const [oldest, endIt] of this.all) {
      this.all.delete(oldest);
      endIt();
      return;
    }
  }

  /** Somebody has come back, so it doesn't end by itself any more. */
  public wake(id: string): void {
    this.all.delete(id);
  }
}
