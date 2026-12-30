// A query that somebody watches, live from the server. It knows no page, as all live data here.
// Core's `holdQuery` does this too, and more than this app needs: the one page that asks would load 3 KB for it.
import { type QuickdrawConnection, callData } from "@fitzzero/quickdraw-core/client/core";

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
