// One chat, live from the server: what it's called, what people have written there, and how somebody
// writes something. It knows no page, so a test runs it against the real server.
import { type EntityOf, QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  type LiveStore,
  type QuickdrawConnection,
  callData,
  holdCollection,
  holdEntity,
  liveStoreOf,
  newId,
} from "@fitzzero/quickdraw-core/client/core";
import { chatContract, messageContract } from "@project/shared";
import { People } from "../people";

export interface Message {
  readonly id: string;
  /** The id of whoever has written it. */
  readonly by: string;
  readonly name: string;
  /** The address of their picture, if they have one. */
  readonly face: string | null;
  readonly words: string;
  readonly at: Date;
  /** It doesn't go on from the one above it, so it says who has written it. */
  readonly isFirst: boolean;
}
/** One of my own that the server didn't take, and why. */
export interface Refused {
  readonly id: string;
  readonly words: string;
  readonly error: unknown;
}
/** Nothing of it is there at first. What is there stays when a later answer fails. */
export interface Talk {
  readonly title?: string;
  /** The oldest one first. A page begins with the newest ones. */
  readonly messages?: readonly Message[];
  /** My own that aren't there yet, and then those that the server didn't take. They stand below all others. */
  readonly coming?: readonly Message[];
  readonly refused?: readonly Refused[];
  /** The server has older ones, or they're on their way. */
  readonly older?: "there" | "on their way";
  /** Nothing of it can be seen here. */
  readonly closed?: "not mine" | "deleted";
  readonly error?: unknown;
}

/** What somebody writes within five minutes goes on from what they have written before, on the same day. */
const PAUSE = 5 * 60_000;
const goesOn = (from: Message | undefined, by: string, at: Date): boolean =>
  from?.by === by &&
  at.getTime() - from.at.getTime() < PAUSE &&
  at.toDateString() === from.at.toDateString();

type Item = EntityOf<typeof messageContract> & {
  readonly user: { readonly name: string | null; readonly image: string | null };
};
const refusedOf = ({ id, content }: Item, error: unknown): Refused => ({
  id,
  words: content,
  error,
});

/** `show` hears of the chat now, and whenever something of it changes, until `end`. */
export class LiveChat {
  private readonly store: LiveStore;
  private readonly people: People;
  private held: ReturnType<LiveChat["hold"]>;
  private isOver = false;
  // quickdraw-5.0 finding: without React, nothing shows at once what a call will change, or keeps what
  // the server has refused. So both are lists of our own, and `send`, `retry` and `dismiss` look after
  // them. Gone with the next release of quickdraw-core (#204), which does all of that by itself
  private coming: readonly Item[] = [];
  private refused: readonly Refused[] = [];
  /** A message is the same object for as long as nothing in it changes, so a page draws only the others. */
  private readonly known = new Map<string, { readonly item: Item; readonly message: Message }>();

  constructor(
    private readonly connection: QuickdrawConnection,
    private readonly at: { readonly id: string; readonly me: string },
    private readonly show: (talk: Talk) => void,
  ) {
    this.store = liveStoreOf(connection);
    this.people = new People(this.store, this.tell);
    // Whatever I send has my name on it at once
    this.people.nameOf(at.me);
    this.held = this.hold();
    this.tell();
  }

  /** Brings the messages before the first one. */
  public older(): void {
    // What comes of it comes by itself, and when nothing does, one can ask again
    this.held.list.loadMore().catch(() => undefined);
  }

  /** Asks for all of it again. */
  public again(): void {
    this.release();
    this.show({});
    // quickdraw-5.0 finding: a list has `refresh`, and a single row has nothing like that. It's asked
    // for anew once nobody holds it any more, and that only counts from the next tick on
    setTimeout(() => {
      if (!this.isOver) this.held = this.hold();
    });
  }

  public send(content: string, id = newId()): void {
    const { id: chatId, me: userId } = this.at;
    const item = {
      ...{ id, chatId, userId, content, role: "user", createdAt: new Date().toISOString() },
      user: { name: null, image: null },
    };
    this.coming = [...this.coming, item];
    this.tell();
    const call = {
      service: messageContract.name,
      method: "postMessage",
      kind: "mutation",
    } as const;
    callData(this.connection, { ...call, input: { id, chatId, content } }).catch(
      (error: unknown) => {
        this.coming = this.coming.filter((one) => one !== item);
        // The server had it already, and only its answer was lost
        const isThere = error instanceof QuickdrawError && error.code === "CONFLICT";
        if (!isThere) this.refused = [...this.refused, refusedOf(item, error)];
        this.tell();
      },
    );
  }

  /** Sends one again that the server didn't take. It's the same one, so it never gets there twice. */
  public retry(id: string): void {
    const words = this.refused.find((one) => one.id === id)?.words;
    this.dismiss(id);
    if (words !== undefined) this.send(words, id);
  }

  public dismiss(id: string): void {
    this.refused = this.refused.filter((one) => one.id !== id);
    this.tell();
  }

  public end(): void {
    this.isOver = true;
    this.release();
    this.people.release();
  }

  private hold() {
    const { id } = this.at;
    const list = { contract: messageContract, collection: "byChat", scope: id } as const;
    return {
      chat: holdEntity(this.store, { contract: chatContract, id }, this.tell),
      list: holdCollection(this.store, list, this.tell),
    };
  }

  private release(): void {
    this.held.chat.release();
    this.held.list.release();
  }

  private readonly tell = (): void => {
    this.show(this.talk());
  };

  private talk(): Talk {
    const [chat, list] = [this.held.chat.current(), this.held.list.current()];
    // The server says so of a chat that isn't there, too. So nobody finds out which ones there are
    if (chat.error?.code === "FORBIDDEN") return { closed: "not mine" };
    if (chat.isRemoved) return { closed: "deleted" };
    const title = chat.data && { title: chat.data.title };
    const { items, byId, isLoading, hasMore, isLoadingMore } = list;
    const error = (chat.data ? null : chat.error) ?? (items.length === 0 ? list.error : null);
    if (error !== null) return { ...title, error };
    if (isLoading) return { ...title };
    this.coming = this.coming.filter(({ id }) => !byId.has(id));
    this.refused = this.refused.filter(({ id }) => !byId.has(id));
    const messages = this.inOrder([...items].reverse());
    return {
      ...{ ...title, messages, refused: this.refused },
      coming: this.inOrder(this.coming, messages.at(-1)),
      ...(hasMore && { older: isLoadingMore ? "on their way" : "there" }),
    };
  }

  /** Each of them looks at the one above it. */
  private inOrder(items: readonly Item[], above?: Message): readonly Message[] {
    const all: Message[] = [];
    for (const item of items) all.push(this.messageOf(item, all.at(-1) ?? above));
    return all;
  }

  private messageOf(item: Item, above: Message | undefined): Message {
    const { id, userId: by, content: words, createdAt } = item;
    const name = this.people.nameOf(by, item.user.name ?? "User");
    const face = this.people.faceOf(by, item.user.image);
    const at = new Date(createdAt);
    const isFirst = !goesOn(above, by, at);
    const { item: was, message: last } = this.known.get(id) ?? {};
    const isSame = last?.name === name && last.face === face && last.isFirst === isFirst;
    if (was === item && isSame) return last;
    const message = { id, by, name, face, words, at, isFirst };
    this.known.set(id, { item, message });
    return message;
  }
}

/** The server takes no longer message. */
export const LONGEST = 10_000;
