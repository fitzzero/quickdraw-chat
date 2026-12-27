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
  /** There's no such board, or this person may not see it, or not any more. */
  | { readonly is: "not here" }
  | { readonly is: "there"; readonly title: string; readonly canDraw: boolean };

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
  let isRefused = false;
  /** Undefined until the whole board has come for the first time. A break after that is the board's to tell. */
  let canDraw: boolean | undefined;
  const update = (): void => {
    show(seen());
  };
  const wire = new BoardWire(connection, {
    id,
    page: newId(),
    onRefused: () => {
      isRefused = true;
      update();
    },
  });
  const row = holdEntity(store, { contract: boardContract, id }, update);

  function seen(): Seen {
    const session = sessionOf(connection.getState());
    if (session.is !== "signed in") return session;
    if (isRefused) return { is: "not here" };
    const { data, isLoading } = row.current();
    if (canDraw === undefined || isLoading) return { is: "connecting" };
    // Without its title, a board is still a board
    return { is: "there", title: data?.title ?? "Board", canDraw };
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
      const input = { id, title };
      const service = boardContract.name;
      await callData(connection, { service, method: "update", kind: "mutation", input });
    },
    close: () => {
      for (const end of ends) end();
      row.release();
      wire.close();
    },
  };
}
