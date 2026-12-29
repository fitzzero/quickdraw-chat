// One chat, live from the server: what it's called, what people have written there, and how somebody
// writes something. It knows no page, so a test runs it against the real server.
import {
  type CollectionSnapshot,
  type LiveMutation,
  type LiveStore,
  type QuickdrawConnection,
  type RefusedItem,
  holdCollection,
  holdEntity,
  liveStoreOf,
  mutationOf,
  newId,
} from "@fitzzero/quickdraw-core/client/core";
import { type MessageDTO, chatContract, messageContract } from "@project/shared";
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
/** One of my own that the server didn't take, why, and what somebody can do about it. */
export interface Refused {
  readonly id: string;
  readonly words: string;
  readonly error: unknown;
  readonly retry: () => void;
  readonly dismiss: () => void;
}
/** Nothing of it is there at first. What is there stays when a later answer fails. */
export interface Talk {
  readonly title?: string;
  /** The oldest one first. A page begins with the newest ones. */
  readonly messages?: readonly Message[];
  /** My own that are on their way, and then those that the server didn't take. They stand below all others. */
  readonly coming?: readonly Message[];
  readonly refused?: readonly Refused[];
  /** Those on their way whose answer got lost. The next load of the list says whether the server has them. */
  readonly checking?: ReadonlySet<string>;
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

/** So long after the server has refused a list that was there, it's asked for again, in milliseconds. */
const MOMENT = 3_000;

/**
 * One chat, for as long as the app is open. It hears of the server from the first `start` until `end`,
 * and tells it from each `start` until `rest`.
 */
export class LiveChat {
  private readonly store: LiveStore;
  private readonly people: People;
  private readonly posting: LiveMutation<typeof messageContract, "postMessage">;
  private readonly naming: LiveMutation<typeof chatContract, "updateTitle">;
  private held: ReturnType<LiveChat["hold"]> | undefined;
  /** What the server is asked for once more. Until it answers, nothing of it is shown. */
  private asked: typeof this.held;
  private soon: ReturnType<typeof setTimeout> | undefined;
  /** Whoever shows it right now. */
  private show: ((talk: Talk) => void) | undefined;
  /** A message is the same object for as long as nothing in it changes, so a page draws only the others. */
  private readonly known = new Map<
    string,
    { readonly item: MessageDTO; readonly message: Message }
  >();

  constructor(
    connection: QuickdrawConnection,
    private readonly at: { readonly id: string; readonly me: string },
  ) {
    this.store = liveStoreOf(connection);
    this.people = new People(this.store, this.tell);
    // A message is in the list from the start, and one that the server refuses stays with it
    this.posting = mutationOf(this.store, {
      contract: messageContract,
      method: "postMessage",
      optimistic: ({ id, chatId, content }, cache) => {
        const { me: userId } = this.at;
        const user = { id: userId, name: null, image: null };
        const item = { id, chatId, userId, content, role: "user", createdAt: this.next(), user };
        cache.addItem("byChat", chatId, item, { onRefused: "keep" });
      },
    });
    // The answer is the chat itself, so its new name is there at once, and goes when the server refuses
    this.naming = mutationOf(this.store, { contract: chatContract, method: "updateTitle" });
  }

  /** `show` hears at once what is there, and then whenever something of it changes. */
  public start(show: (talk: Talk) => void): void {
    // Whatever I send has my name on it at once
    this.people.nameOf(this.at.me);
    this.show = show;
    // It can have closed while nobody was there, and be open again by now
    if (this.held !== undefined && !this.isWell) this.again();
    else {
      this.held ??= this.hold();
      this.tell();
    }
  }

  /** Nobody looks at it. It goes on listening, so the next `start` has all of it, with the news in it. */
  public rest(): void {
    this.show = undefined;
  }

  /** All of it is there. What has failed gets asked anew the next time, so that doesn't have to rest. */
  public get isWell(): boolean {
    return this.talk().messages !== undefined;
  }

  public end(): void {
    this.rest();
    this.release();
    this.people.release();
  }

  /** Brings the messages before the first one. */
  public older(): void {
    // What comes of it comes by itself, and when nothing does, one can ask again
    this.held?.list.loadMore().catch(() => undefined);
  }

  /** Asks for all of it again. */
  public again(): void {
    const { held } = this;
    if (held === undefined) return;
    this.asked = held;
    this.tell();
    void Promise.all([held.chat.refresh(), held.list.refresh()]).then(() => {
      if (this.asked === held) this.asked = undefined;
      this.tell();
    });
  }

  /** Sends something. What becomes of it stands with the list, also for whoever comes back later. */
  public send(content: string): void {
    this.posting.mutate({ id: newId(), chatId: this.at.id, content });
    this.tell();
  }

  /** Gives the chat another name. One sees it at once, and the old one again when the server refuses. */
  public async rename(title: string): Promise<void> {
    const answer = this.naming.mutateAsync({ id: this.at.id, title });
    this.tell();
    await answer;
  }

  /** When a new message goes: now, or right after the last one, because this device's clock can be slow. */
  private next(): string {
    const [last] = this.held?.list.current().items ?? [];
    const after = last === undefined ? 0 : Date.parse(last.createdAt) + 1;
    return new Date(Math.max(Date.now(), after)).toISOString();
  }

  private hold() {
    const { id } = this.at;
    const list = { contract: messageContract, collection: "byChat", scope: id } as const;
    return {
      chat: holdEntity(this.store, { contract: chatContract, id }, this.tell),
      list: holdCollection(this.store, list, this.hear),
    };
  }

  // quickdraw-5.0 finding: when the server refuses a list just as it comes back with the line, core only
  // asks for it again after some five minutes, and until then it hears no news. A message of mine would say
  // "Checking…" for as long, or go from the page after ten seconds, though the server has it
  private readonly hear = ({ items, error }: CollectionSnapshot<unknown, unknown>): void => {
    clearTimeout(this.soon);
    if (items.length > 0 && error !== null) {
      this.soon = setTimeout(() => void this.held?.list.refresh(), MOMENT);
    }
    this.tell();
  };

  private release(): void {
    clearTimeout(this.soon);
    this.held?.chat.release();
    this.held?.list.release();
    this.held = undefined;
  }

  private readonly tell = (): void => {
    this.show?.(this.talk());
  };

  private talk(): Talk {
    if (this.held === undefined || this.held === this.asked) return {};
    const [chat, list] = [this.held.chat.current(), this.held.list.current()];
    // The server says so of a chat that isn't there, too. So nobody finds out which ones there are
    if (chat.error?.code === "FORBIDDEN") return { closed: "not mine" };
    if (chat.isRemoved) return { closed: "deleted" };
    const title = chat.data && { title: chat.data.title };
    const { items, pending, checking, isLoading, hasMore, isLoadingMore } = list;
    const error = (chat.data ? null : chat.error) ?? (items.length === 0 ? list.error : null);
    if (error !== null) return { ...title, error };
    if (isLoading) return { ...title };
    const all = [...items].reverse();
    const messages = this.inOrder(all.filter(({ id }) => !pending.has(id)));
    const mine = all.filter(({ id }) => pending.has(id));
    return {
      ...{ ...title, messages, coming: this.inOrder(mine, messages.at(-1)) },
      refused: list.refused.map(refusedOf),
      ...(checking.size > 0 && { checking }),
      ...(hasMore && { older: isLoadingMore ? "on their way" : "there" }),
    };
  }

  /** Each of them looks at the one above it. */
  private inOrder(items: readonly MessageDTO[], above?: Message): readonly Message[] {
    const all: Message[] = [];
    for (const item of items) all.push(this.messageOf(item, all.at(-1) ?? above));
    return all;
  }

  private messageOf(item: MessageDTO, above: Message | undefined): Message {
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

const refusedOf = (one: RefusedItem<MessageDTO>): Refused => ({
  ...{ id: one.item.id, words: one.item.content, error: one.error },
  // It's the same one, so it never gets there twice
  retry: () => {
    void one.retry();
  },
  dismiss: () => {
    one.dismiss();
  },
});

/** The server takes no longer message. */
export const LONGEST = 10_000;
