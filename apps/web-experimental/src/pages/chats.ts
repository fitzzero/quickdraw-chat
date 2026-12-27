// All chats of somebody, live from the server, and how one makes a new one. It knows no page, so a
// test runs it against the real one.
import {
  type QuickdrawConnection,
  callData,
  holdCollection,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { chatContract } from "@project/shared";

export interface Chat {
  readonly id: string;
  readonly title: string;
  readonly members: number;
  /** When somebody wrote there last, and nothing while nobody has. */
  readonly last: Date | undefined;
}
/** Nothing of it is there at first. What is there stays when a later answer fails. */
export interface Chats {
  readonly all?: readonly Chat[];
  readonly error?: unknown;
}

/**
 * The chats of this person, the one with the newest message first. The sidebar holds the same list,
 * so the server is asked once for both. `show` hears of it now, and whenever it changes.
 */
export function watchChats(
  connection: QuickdrawConnection,
  userId: string,
  show: (chats: Chats) => void,
): { readonly again: () => void; readonly end: () => void } {
  const list = { contract: chatContract, collection: "myChats", scope: userId } as const;
  const held = holdCollection(liveStoreOf(connection), { ...list, load: "all" }, tell);
  function tell(): void {
    const { items, isLoading, error } = held.current();
    if (error !== null && items.length === 0) show({ error });
    else if (isLoading) show({});
    else show({ all: items.map(chatOf) });
  }
  tell();
  return {
    again: () => {
      // What comes of it, or that it failed again, comes by itself
      held.refresh().catch(() => undefined);
    },
    end: () => {
      held.release();
    },
  };
}
interface Item {
  readonly id: string;
  readonly title: string;
  readonly memberCount: number;
  readonly lastMessageAt: string;
  readonly createdAt: string;
}
const chatOf = ({ id, title, memberCount, lastMessageAt, createdAt }: Item): Chat => ({
  id,
  title,
  members: memberCount,
  // It begins with the time at which the chat was made
  last: lastMessageAt === createdAt ? undefined : new Date(lastMessageAt),
});

/** The server takes no longer title. */
export const LONGEST = 100;
/** Makes a chat with nobody else in it, and answers with its id. The list hears of it by itself. */
export async function makeChat(connection: QuickdrawConnection, title: string): Promise<string> {
  const call = { service: chatContract.name, method: "createChat", kind: "mutation" } as const;
  const { id } = await callData<{ id: string }>(connection, { ...call, input: { title } });
  return id;
}
