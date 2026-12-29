// One board, as the page around it sees it: its title, and whether it's there
// at all. It knows no page, as live.ts, so a test runs it against the real
// server. What is drawn goes past here, straight from the wire to quickdraw-ui.
import {
  type QuickdrawConnection,
  callData,
  holdEntity,
  liveStoreOf,
  newId,
} from "@fitzzero/quickdraw-core/client/core";
import { boardContract } from "@project/shared";
import { BoardWire } from "@project/shared/board-wire";
import { sessionOf } from "../session";

/** What the page has to say right now. */
export type Seen =
  | { readonly is: "connecting" | "signed out" | "failed" }
  /** The server has no room for it yet, and says why. The page tries again by itself. */
  | { readonly is: "waiting"; readonly why: string }
  /** Another person has signed in since. What is on this page was the first one's. */
  | { readonly is: "somebody else" }
  /** There's no such board, or this person may not see it, or not any more. */
  | { readonly is: "not here" }
  /** It was there, and somebody has deleted it since. */
  | { readonly is: "deleted" }
  | {
      readonly is: "there";
      readonly title: string;
      readonly canDraw: boolean;
      /** Whether this person may let others in. */
      readonly canShare: boolean;
    };

export interface OneBoard {
  /** The board's line to the server, for quickdraw-ui. */
  readonly wire: BoardWire;
  readonly rename: (title: string) => Promise<void>;
  readonly close: () => void;
}

/** Comes to a board as soon as the connection opens. `show` hears what the page has to say, now and whenever it changes. */
export function openOne(
  connection: QuickdrawConnection,
  id: string,
  show: (seen: Seen) => void,
): OneBoard {
  const store = liveStoreOf(connection);
  let who: string | undefined;
  let isRefused = false;
  let waits: string | undefined;
  /** Undefined until the whole board has come for the first time. A break after that is the board's to tell. */
  let canDraw: boolean | undefined;
  const update = (): void => {
    show(seen());
  };
  const wire = new BoardWire(connection, {
    id,
    page: newId(),
    onWaits: ({ message }) => {
      waits = message;
      update();
    },
    onRefused: () => {
      const refuse = (): void => {
        isRefused = true;
        update();
      };
      if (canDraw === undefined) refuse();
      // When a board is deleted, the server says so right after it has ended the streams. A
      // connection keeps its order, so that has arrived once the server answers something else
      else call("get", "query", { id }).then(refuse, refuse);
    },
  });
  const row = holdEntity(store, { contract: boardContract, id }, update);
  const { name: service } = boardContract;
  const call = (method: string, kind: "query" | "mutation", input: object): Promise<unknown> =>
    callData(connection, { service, method, kind, input });

  /** The board isn't there yet. Once it was, `canDraw` is known, and it isn't the server that has no room. */
  function notYet(): Seen {
    if (canDraw !== undefined || waits === undefined) return { is: "connecting" };
    return { is: "waiting", why: waits };
  }

  function seen(): Seen {
    const session = sessionOf(connection.getState());
    if (session.is !== "signed in") return session;
    who ??= session.userId;
    if (who !== session.userId) return { is: "somebody else" };
    const { data, isLoading, isRemoved } = row.current();
    if (isRemoved) return { is: "deleted" };
    if (isRefused) return { is: "not here" };
    if (canDraw === undefined || isLoading) return notYet();
    const { userId } = session;
    const mine = data?.acl?.find((one) => one.userId === userId);
    const canShare = data?.ownerId === userId || mine?.level === "Admin";
    // Without its title, a board is still a board
    return { is: "there", title: data?.title ?? "Board", canDraw, canShare };
  }

  const ends = [
    connection.subscribe(update),
    wire.line((line) => {
      if (line.isUp || canDraw !== undefined) canDraw = line.canDraw;
      update();
    }),
  ];
  return {
    wire,
    rename: async (title) => {
      await call("update", "mutation", { id, title });
    },
    close: () => {
      for (const end of ends) end();
      row.release();
      wire.close();
    },
  };
}
