// What the pages of the boards draw, in the app's library. Whatever opens at a board has the chosen ink, as the
// board itself. The list of boards wears what all pages do.
import Boards from "../board/boards-drawing";
import { look } from "../board/boards-look";
import Keys from "../board/keys-drawing";
import { keysLook, sharesLook } from "../board/look";
import Shares from "../board/shares-drawing";
import { keptInk } from "../ink";
import type { Puts } from "../looks/look";

const ink = keptInk();
export const BOARDS = {
  "list of boards": { drawing: Boards, wears: (puts: Puts) => puts(look) },
  "who may come to a board": { drawing: Shares, wears: () => sharesLook(ink) },
  "agents at a board": { drawing: Keys, wears: () => keysLook(ink) },
};
