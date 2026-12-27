// One chat, live from the server: what it's called, what people have written there, and how somebody
// writes something. It knows no page, so a test runs it against the real server.
import {
  type LiveStore,
  type QuickdrawConnection,
  holdCollection,
  holdEntity,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { chatContract, messageContract } from "@project/shared";
import { People } from "../people";
import type { Item, Outbox, Refused } from "./outbox";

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
/** Nothing of it is there at first. What is there stays when a later answer fails. */
export interface Talk {
  readonly title?: string;
  /** The oldest one first. A page begins with the newest ones. */
  readonly messages?: readonly Message[];
  /** My own that aren't there yet, and then those that the server didn't take. They stand below all others. */
  readonly coming?: readonly Message[];
  readonly refused?: readonly Refused[];
  /** The server hasn't answered to the last one yet, so the next one waits. */
  readonly isSending?: true;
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

/** `show` hears of the chat from `start` on, whenever something of it changes, and never again after `end`. */
export class LiveChat {
  private readonly store: LiveStore;
  private readonly people: People;
  private held: ReturnType<LiveChat["hold"]>;
  private isOver = false;
  /** A message is the same object for as long as nothing in it changes, so a page draws only the others. */
  private readonly known = new Map<string, { readonly item: Item; readonly message: Message }>();

  constructor(
    connection: QuickdrawConnection,
    private readonly at: { readonly id: string; readonly me: string },
    private readonly outbox: Outbox,
    private readonly show: (talk: Talk) => void,
  ) {
    this.store = liveStoreOf(connection);
    this.people = new People(this.store, this.tell);
    // Whatever I send has my name on it at once
    this.people.nameOf(at.me);
    this.held = this.hold();
  }

  /** It says at once what is there. So whoever makes one has it already when `show` leads back to them. */
  public start(): void {
    const refresh = async (): Promise<void> => {
      await this.held.list.refresh();
    };
    this.outbox.reader = { tell: this.tell, refresh };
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

  public end(): void {
    this.isOver = true;
    this.outbox.reader = undefined;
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
    if (!this.isOver) this.show(this.talk());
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
    this.outbox.clear(byId);
    const { coming, refused, isSending } = this.outbox;
    const messages = this.inOrder([...items].reverse());
    return {
      ...{ ...title, messages, refused, ...(isSending && { isSending }) },
      coming: this.inOrder(coming, messages.at(-1)),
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
