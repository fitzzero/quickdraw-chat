// One chat, live from the server: what it's called, what people have written there, and how somebody
// writes something. It knows no page, so a test runs it against the real server.
import type { EntityOf } from "@fitzzero/quickdraw-core";
import {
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
  readonly words: string;
  readonly at: Date;
  /** One of my own that isn't there yet, and one that the server didn't take. */
  readonly is?: "on its way" | "refused";
  /** Why it didn't. */
  readonly error?: unknown;
}
/** Nothing of it is there at first. What is there stays when a later answer fails. */
export interface Talk {
  readonly title?: string;
  /** The oldest one first. A page begins with the newest ones. */
  readonly messages?: readonly Message[];
  /** The server has older ones, or they're on their way. */
  readonly older?: "there" | "on their way";
  /** Nothing of it can be seen here. */
  readonly closed?: "not mine" | "deleted";
  readonly error?: unknown;
}
/** What somebody can do in a chat. */
export interface Chatting {
  /** Brings the older messages before the first one. */
  readonly older: () => void;
  /** Asks for all of it again. */
  readonly again: () => void;
  readonly send: (words: string) => void;
  /** With one that the server didn't take. */
  readonly retry: (id: string) => void;
  readonly dismiss: (id: string) => void;
  readonly end: () => void;
}

type Item = EntityOf<typeof messageContract> & { readonly user: { readonly name: string | null } };
interface Own extends Pick<Message, "is" | "error"> {
  readonly item: Item;
}

/** `show` hears of the chat now, and whenever something of it changes. */
export function watchChat(
  connection: QuickdrawConnection,
  { id, me }: { readonly id: string; readonly me: string },
  show: (talk: Talk) => void,
): Chatting {
  const store = liveStoreOf(connection);
  const people = new People(store, tell);
  const hold = () => ({
    chat: holdEntity(store, { contract: chatContract, id }, tell),
    list: holdCollection(
      store,
      { contract: messageContract, collection: "byChat", scope: id },
      tell,
    ),
  });
  let held = hold();
  let isOver = false;
  // TODO: quickdraw-core's `mutationOf` does all of this with its next release
  let own: readonly Own[] = [];

  /** A message is the same object for as long as nothing in it changes, so a page draws only the others. */
  const known = new Map<string, { readonly item: Item; readonly message: Message }>();
  const messageOf = (item: Item, more: Omit<Own, "item"> = {}): Message => {
    const name = people.nameOf(item.userId, item.user.name ?? "User");
    const last = known.get(item.id);
    if (last?.item === item && last.message.name === name && last.message.is === more.is) {
      return last.message;
    }
    const { userId, content, createdAt } = item;
    const at = new Date(createdAt);
    const message = { id: item.id, by: userId, name, words: content, at, ...more };
    known.set(item.id, { item, message });
    return message;
  };
  function talk(): Talk {
    const [chat, list] = [held.chat.current(), held.list.current()];
    // The server says so of a chat that isn't there, too. So nobody finds out which ones there are
    if (chat.error?.code === "FORBIDDEN") return { closed: "not mine" };
    if (chat.isRemoved) return { closed: "deleted" };
    const title = chat.data && { title: chat.data.title };
    const { items, byId, isLoading, hasMore, isLoadingMore } = list;
    const error = (chat.data ? null : chat.error) ?? (items.length === 0 ? list.error : null);
    if (error !== null) return { ...title, error };
    if (isLoading) return { ...title };
    const mine = own.filter(({ item }) => !byId.has(item.id));
    return {
      ...title,
      messages: [
        ...items.map((item) => messageOf(item)).reverse(),
        ...mine.map(({ item, ...more }) => messageOf(item, more)),
      ],
      ...(hasMore && { older: isLoadingMore ? "on their way" : "there" }),
    };
  }
  function tell(): void {
    show(talk());
  }
  // Whatever I send has my name on it at once
  people.nameOf(me);
  tell();

  const release = (): void => {
    held.chat.release();
    held.list.release();
  };
  const send = (content: string): void => {
    const [mine, createdAt] = [newId(), new Date().toISOString()];
    const item = { id: mine, chatId: id, userId: me, content, role: "user", createdAt };
    own = [...own, { item: { ...item, user: { name: null } }, is: "on its way" }];
    tell();
    const call = {
      service: messageContract.name,
      method: "postMessage",
      kind: "mutation",
    } as const;
    callData(connection, { ...call, input: { id: mine, chatId: id, content } }).catch(
      (error: unknown) => {
        own = own.map((one) => (one.item.id === mine ? { ...one, is: "refused", error } : one));
        tell();
      },
    );
  };
  const dismiss = (gone: string): void => {
    own = own.filter(({ item }) => item.id !== gone);
    tell();
  };
  return {
    older: () => {
      // What comes of it comes by itself, and when nothing does, one can ask again
      held.list.loadMore().catch(() => undefined);
    },
    again: () => {
      release();
      show({});
      // quickdraw-5.0 finding: a list has `refresh`, and a single row has nothing like that. It's
      // asked for anew once nobody holds it any more, and that only counts from the next tick on
      setTimeout(() => {
        if (!isOver) held = hold();
      });
    },
    send,
    retry: (gone) => {
      const words = own.find(({ item }) => item.id === gone)?.item.content;
      dismiss(gone);
      if (words !== undefined) send(words);
    },
    dismiss,
    end: () => {
      isOver = true;
      release();
      people.release();
    },
  };
}

/** The server takes no longer message. */
export const LONGEST = 10_000;
