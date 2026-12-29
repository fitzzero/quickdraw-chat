/** What everybody at an open board hears at once. */

import { boardContract } from "@project/shared";
import { qd } from "../../quickdraw.js";

export const strokes = qd.stream(boardContract, "strokes");
export const hands = qd.stream(boardContract, "hands");
