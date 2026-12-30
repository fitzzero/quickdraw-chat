// What somebody writes in the field of a chat, until it goes.
import { type Own, canSend } from "./chat-own";
import { type Setter, frame } from "./pages";

/**
 * Enter is never forgotten: when nothing can go yet, it goes as soon as it can, only once, and only what stands in the
 * field by then.
 */
export class Writing {
  /** Whoever comes back finds what they had begun to write. */
  public kept = "";
  /** Changes the page that somebody is on. */
  public set: Setter<Own> = () => undefined;
  /** Somebody has pressed Enter, and it couldn't go yet. */
  private isMeant = false;

  constructor(private readonly post: (words: string) => void) {}

  public readonly type = (draft: string): void => {
    this.set(() => ({ draft }));
    // Whoever empties the field takes it back
    if (draft.trim() === "") this.isMeant = false;
  };

  public readonly send = (): void => {
    let words = "";
    this.set((now) => {
      const [draft, isReady] = [now.draft.trim(), canSend(now, frame.now.isLost)];
      this.isMeant = !isReady && draft !== "";
      words = isReady ? draft : "";
      return isReady ? { draft: "" } : {};
    });
    if (words !== "") this.post(words);
  };

  /** Something has come in, and what is meant to go may have waited for just that. */
  public take(change: Partial<Own>): void {
    this.set(() => change);
    if (this.isMeant) this.send();
  }

  /** Somebody goes elsewhere, and what is meant to go doesn't wait for them. */
  public leave(): void {
    if (!this.isMeant) return;
    const words = this.kept.trim();
    [this.kept, this.isMeant] = ["", false];
    this.post(words);
  }
}
