// Live data without a page, so a test can run it against the real server: who is signed in and how
// many chats they have, and a query that somebody watches.
import {
  type QuickdrawConnection,
  callData,
  holdCollection,
  holdEntity,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { chatContract, userContract } from "@project/shared";
import { type Session, sessionOf } from "./session";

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

  function seen(session: Session): Seen {
    if (session.is !== "signed in") return session;
    if (held === undefined) return { is: "connecting" };
    const { data, error } = held.user.current();
    const { totalCount, error: listError } = held.chats.current();
    if (error !== null || listError !== null) return { is: "failed" };
    if (data === undefined || totalCount === null) return { is: "connecting" };
    return { is: "signed in", name: data.name, chats: totalCount };
  }

  function update(): void {
    const session = sessionOf(connection.getState());
    const userId = session.is === "signed in" ? session.userId : undefined;
    if (held?.userId !== userId) {
      held?.user.release();
      held?.chats.release();
      held = userId === undefined ? undefined : hold(userId);
    }
    show(seen(session));
  }

  connection.subscribe(update);
  update();
}

/** A query, and the models whose rows change its answer. */
interface Watched {
  readonly service: string;
  readonly method: string;
  readonly input: object;
  readonly models: readonly string[];
}
/** What a watched query has to say. An answer stays there when a later one fails. */
export interface Answer<T> {
  readonly data?: T;
  readonly error?: unknown;
}
export interface Watching {
  /** Asks once more, for whoever presses "Try again". */
  readonly again: () => void;
  readonly end: () => void;
}

/**
 * Asks a query, and asks again whenever one of these models has changed, and after a lost
 * connection. One question is on its way at a time, and what changes meanwhile is one more after it.
 */
export function watchQuery<T>(
  connection: QuickdrawConnection,
  { service, method, input, models }: Watched,
  show: (answer: Answer<T>) => void,
): Watching {
  const topic = { service, topic: "service", key: JSON.stringify([method, input]) };
  const now = { isAsking: false, isOld: false, hasEnded: false };
  let answer: Answer<T> = {};

  async function ask(): Promise<void> {
    now.isOld = true;
    if (now.isAsking) return;
    now.isAsking = true;
    while (now.isOld && !now.hasEnded) {
      now.isOld = false;
      try {
        // From then on, the server tells whatever changes
        await connection.waitForJoin(topic);
        answer = { data: await callData<T>(connection, { service, method, input }) };
      } catch (error) {
        answer = { ...answer, error };
      }
      if (!now.hasEnded) show(answer);
    }
    now.isAsking = false;
  }

  const again = (): void => {
    void ask();
  };
  const ends = [
    connection.watch({ ...topic, models, onChanged: again, onJoined: again }),
    connection.onHello(again),
  ];
  return {
    again,
    end: () => {
      now.hasEnded = true;
      for (const end of ends) end();
    },
  };
}
