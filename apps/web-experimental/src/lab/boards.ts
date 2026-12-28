// What the pages of the boards draw, in the app's library. They have one look, in the chosen ink.
import Boards from "../board/boards-drawing";
import Keys from "../board/keys-drawing";
import { boardsLook, keysLook, sharesLook } from "../board/look";
import Shares from "../board/shares-drawing";
import { keptInk } from "../ink";

const ink = keptInk();
export const BOARDS = {
  "list of boards": { drawing: Boards, wears: () => boardsLook(ink) },
  "who may come to a board": { drawing: Shares, wears: () => sharesLook(ink) },
  "agents at a board": { drawing: Keys, wears: () => keysLook(ink) },
};
