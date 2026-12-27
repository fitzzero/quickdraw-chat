// What I have sent in one chat, and what has become of it. It outlives the page that shows it: what the
// server answers while nobody is there is still here for whoever comes back.
//
// quickdraw-5.0 finding: without React, nothing shows at once what a call will change, or keeps what
// the server has refused. This file does both, for messages. Gone with the next release of
// quickdraw-core (#204), which does that for every call.
import { type EntityOf, QuickdrawError } from "@fitzzero/quickdraw-core";
import { type QuickdrawConnection, callData, newId } from "@fitzzero/quickdraw-core/client/core";
import { messageContract } from "@project/shared";

/** A message, as the server's list has it. */
export type Item = EntityOf<typeof messageContract> & {
  readonly user: { readonly name: string | null; readonly image: string | null };
};
/** One of my own that the server didn't take, and why. */
export interface Refused {
  readonly id: string;
  readonly words: string;
  readonly error: unknown;
}
/** Whoever shows the chat right now. */
interface Reader {
  /** Something in here has changed. */
  readonly tell: () => void;
  /** Asks the server for the list again. */
  readonly refresh: () => Promise<unknown>;
}

/** The list hears of a message a moment after the answer to it. So long, that may take, in milliseconds. */
const MOMENT = 1_000;
const after = (time: number): Promise<void> =>
  new Promise((go) => {
    setTimeout(go, time);
  });

export class Outbox {
  /** They aren't in the server's list yet. */
  public coming: readonly Item[] = [];
  public refused: readonly Refused[] = [];
  public reader: Reader | undefined;
  /** So many have no answer yet. */
  private waiting = 0;

  constructor(
    private readonly connection: QuickdrawConnection,
    private readonly at: { readonly id: string; readonly me: string },
  ) {}

  public get isSending(): boolean {
    return this.waiting > 0;
  }

  public send(content: string, id = newId()): void {
    const { id: chatId, me: userId } = this.at;
    const item = {
      ...{ id, chatId, userId, content, role: "user", createdAt: new Date().toISOString() },
      user: { name: null, image: null },
    };
    this.waiting += 1;
    this.coming = [...this.coming, item];
    this.reader?.tell();
    void this.bring(item);
  }

  /** Sends one again that the server didn't take. It's the same one, so it never gets there twice. */
  public retry(id: string): void {
    const words = this.refused.find((one) => one.id === id)?.words;
    this.dismiss(id);
    if (words !== undefined) this.send(words, id);
  }

  public dismiss(id: string): void {
    this.refused = this.refused.filter((one) => one.id !== id);
    this.reader?.tell();
  }

  /** The list has these by now. */
  public clear(there: ReadonlyMap<string, unknown>): void {
    this.coming = this.coming.filter(({ id }) => !there.has(id));
    this.refused = this.refused.filter(({ id }) => !there.has(id));
  }

  private async bring(item: Item): Promise<void> {
    const { id, content: words } = item;
    const error = await this.post(item);
    this.waiting -= 1;
    if (error === undefined) {
      this.reader?.tell();
      await after(MOMENT);
      // The server has it, and the list still hasn't. Maybe somebody has deleted it already
      if (this.coming.includes(item)) await this.reader?.refresh().catch(() => undefined);
    } else this.refused = [...this.refused, { id, words, error }];
    // Also when the list has it by now, or the next one would wait for good
    this.coming = this.coming.filter((one) => one !== item);
    this.reader?.tell();
  }

  /** Says why the server didn't take it. */
  private async post({ id, chatId, content }: Item): Promise<unknown> {
    const { name: service } = messageContract;
    const call = { service, method: "postMessage", kind: "mutation" } as const;
    try {
      await callData(this.connection, { ...call, input: { id, chatId, content } });
      return undefined;
    } catch (error) {
      // It had it already, and only its answer was lost
      return error instanceof QuickdrawError && error.code === "CONFLICT" ? undefined : error;
    }
  }
}
