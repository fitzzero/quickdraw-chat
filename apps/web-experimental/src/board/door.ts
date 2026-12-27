// The closed door of a board: somebody has its address, but nobody has shared it with
// them. It looks the same where there's no board at all, so a stranger learns nothing.
import {
  type QuickdrawConnection,
  callData,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { boardContract } from "@project/shared";
import { sessionOf } from "../session";

/** How it stands at the door: it's closed, or this person can't wait here any longer. */
export type AtDoor = "closed" | "signed out" | "failed";

interface Around {
  /** Somebody has let this person in. It's called once, and then the door is over. */
  readonly onOpen: () => void;
  readonly show: (now: AtDoor) => void;
}

/** Waits until somebody shares the board. Answers with how to go away. */
export function waitAt(
  connection: QuickdrawConnection,
  id: string,
  { onOpen, show }: Around,
): () => void {
  const { events, name: service } = boardContract;
  const leave = (): void => {
    for (const end of ends.splice(0)) end();
  };
  const open = (): void => {
    if (ends.length === 0) return;
    leave();
    onOpen();
  };
  const ends = [
    liveStoreOf(connection).events.on(service, "level", (said) => {
      if (events.level.payload.parse(said).id === id) open();
    }),
    // It can also have happened while this page had no connection
    connection.onHello(() => {
      callData(connection, { service, method: "get", kind: "query", input: { id } }).then(
        open,
        () => undefined,
      );
    }),
    connection.subscribe(() => {
      const { is } = sessionOf(connection.getState());
      if (is === "signed out" || is === "failed") show(is);
    }),
  ];
  show("closed");
  return leave;
}
