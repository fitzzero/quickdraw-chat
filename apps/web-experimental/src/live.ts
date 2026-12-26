// Who is signed in and how many chats they have, live from the server.
// It knows no page, so a test can run it against the real server.
import {
  type QuickdrawConnection,
  holdCollection,
  holdEntity,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { chatContract, userContract } from "@project/shared";

/** What the page has to say right now. */
export type Seen =
  | { readonly is: "connecting" | "signed out" | "failed" }
  | { readonly is: "signed in"; readonly name: string | null; readonly chats: number };

/** Calls `show` with what the page has to say, now and whenever it changes. */
export function follow(connection: QuickdrawConnection, show: (seen: Seen) => void): void {
  const store = liveStoreOf(connection);
  let held: ReturnType<typeof hold> | undefined;

  function hold(userId: string) {
    const user = holdEntity(store, { contract: userContract, id: userId }, update);
    const chats = holdCollection(
      store,
      { contract: chatContract, collection: "myChats", scope: userId, limit: 1 },
      update,
    );
    return { userId, user, chats };
  }

  function seen(): Seen {
    const { hello, status, refusal } = connection.getState();
    // The server was updated and this page is from before: signing in again
    // would not help, a reload does
    if (refusal?.code === "PROTOCOL_MISMATCH") return { is: "failed" };
    if (hello === null) {
      const ended = status === "disconnected" || status === "refused";
      return { is: ended ? "signed out" : "connecting" };
    }
    if (held === undefined) return { is: "signed out" };
    const { data, error } = held.user.current();
    const { totalCount, error: listError } = held.chats.current();
    if (error !== null || listError !== null) return { is: "failed" };
    if (data === undefined || totalCount === null) return { is: "connecting" };
    return { is: "signed in", name: data.name, chats: totalCount };
  }

  function update(): void {
    const userId = connection.getState().hello?.userId ?? undefined;
    if (held?.userId !== userId) {
      held?.user.release();
      held?.chats.release();
      held = userId === undefined ? undefined : hold(userId);
    }
    show(seen());
  }

  connection.subscribe(update);
  update();
}
