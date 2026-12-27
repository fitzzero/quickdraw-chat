// "Share", at the corner of a board: who may come here, for whoever may let others in.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { copy, find } from "../app";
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
  return (canShare) => {
    if (!canShare) panel.close();
    button.hidden = !canShare;
  };
}
