// "Share", at the corner of a board: who may come here, for whoever may let others in.
// They also see who is at the door.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { copy, find } from "../app";
import { knocksOf } from "./knocks";
import { sharesLook } from "./look";
import { panelOf } from "./panel";
import { Shares } from "./shares";
import { sharesScreen } from "./shares-screen";

/** Answers with how to say whether this person may share the board right now. */
export function offerShare(
  connection: QuickdrawConnection,
  board: string,
): (canShare: boolean) => void {
  const button = find("#share", HTMLButtonElement);
  const shares = new Shares(connection, board);
  const address = location.origin + location.pathname;
  const panel = panelOf(button, sharesLook, (close) =>
    sharesScreen({ shares, copy: () => copy(address), close }),
  );
  const show = knocksOf(shares);
  let stop: (() => void) | undefined;
  return (canShare) => {
    button.hidden = !canShare;
    if (canShare) {
      stop ??= shares.atDoor(show);
      return;
    }
    panel.close();
    stop?.();
    stop = undefined;
  };
}
