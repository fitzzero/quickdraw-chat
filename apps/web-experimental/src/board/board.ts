// One board, as the page around it sees it: its title, and whether it's there
// at all. It knows no page, as live.ts, so a test runs it against the real
// server. What is drawn goes past here, straight from the wire to quickdraw-ui.
import type { EntityOf } from "@fitzzero/quickdraw-core";
import {
  type QuickdrawConnection,
  type WhoIsHere,
  callData,
  holdEntity,
  liveStoreOf,
  newId,
} from "@fitzzero/quickdraw-core/client/core";
import { boardContract } from "@project/shared";
import { BoardWire } from "@project/shared/board-wire";

/** What the page has to say right now. */
export type Seen =
  | { readonly is: "connecting" | "signed out" | "failed" }
  /** The server has no room for one more open board. This goes on by itself once somebody closes one. */
  | { readonly is: "waiting" }
  /** Another person has signed in since. What is on this page was the first one's, and it loads anew by itself. */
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
      /** The server has no room for more, so what somebody draws stays on this page for now. */
      readonly isWaiting?: true;
    };

export interface OneBoard {
  /** The board's line to the server, for quickdraw-ui. */
  readonly wire: BoardWire;
  readonly rename: (title: string) => Promise<void>;
  readonly close: () => void;
}

/** Whether somebody may let others in: it's their board, or they have that right on it. */
const mayShare = (
  userId: string,
  board: Partial<Pick<EntityOf<typeof boardContract>, "ownerId" | "acl">> | null | undefined,
): boolean =>
  board?.ownerId === userId || board?.acl?.find((one) => one.userId === userId)?.level === "Admin";

interface Around {
  /** Who is at the page. There's one of these for each connection. */
  readonly here: WhoIsHere;
  /** Hears what the page has to say, now and whenever it changes. */
  readonly show: (seen: Seen) => void;
}

/** Comes to a board as soon as the connection opens. */
export function openOne(
  connection: QuickdrawConnection,
  id: string,
  { here, show }: Around,
): OneBoard {
  const store = liveStoreOf(connection);
  let isRefused = false;
  let isWaiting = false;
  /** Undefined until the whole board has come for the first time. A break after that is the board's to tell. */
  let canDraw: boolean | undefined;
  const update = (): void => {
    show(seen());
  };
  const wire = new BoardWire(connection, {
    id,
    page: newId(),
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
    onWaits: (waits) => {
      isWaiting = waits;
      update();
    },
  });
  const row = holdEntity(store, { contract: boardContract, id }, update);
  const { name: service } = boardContract;
  const call = (method: string, kind: "query" | "mutation", input: object): Promise<unknown> =>
    callData(connection, { service, method, kind, input });

  function seen(): Seen {
    const { is, userId } = here.current();
    // Signing in again would not help there, a reload does
    if (is === "too old") return { is: "failed" };
    if (is !== "signed in") return { is };
    const { data, isLoading, isRemoved } = row.current();
    if (isRemoved) return { is: "deleted" };
    if (isRefused) return { is: "not here" };
    if (canDraw === undefined || isLoading) return { is: isWaiting ? "waiting" : "connecting" };
    const canShare = mayShare(userId ?? "", data);
    // Without its title, a board is still a board
    const there = { is: "there", title: data?.title ?? "Board", canDraw, canShare } as const;
    return isWaiting ? { ...there, isWaiting } : there;
  }

  const ends = [
    here.subscribe(update),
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
