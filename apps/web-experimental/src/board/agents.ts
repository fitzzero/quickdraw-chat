// "Agents", at the corner of a board: the keys with which they draw along from
// other machines.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { copy, find } from "../app";
import { Keys } from "./keys";
import { keysScreen } from "./keys-screen";
import { keysLook } from "./look";
import { type Panel, panelOf } from "./panel";

/** Offers them where the server takes keys. */
export function offerAgents(connection: QuickdrawConnection): Panel {
  const button = find("#agents", HTMLButtonElement);
  const keys = new Keys(connection);
  connection.onHello(({ userId }) => {
    if (userId === null) return;
    void keys.areTaken().then((areTaken) => {
      button.hidden = !areTaken;
    });
  });
  return panelOf(button, keysLook, (close) => keysScreen({ keys, copy, close }));
}
