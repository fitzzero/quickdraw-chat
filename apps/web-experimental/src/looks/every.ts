// Every look at once. Only the build takes this (choices.ts), and the lab: any other page loads the one look
// that somebody wears (kept.ts).
import { keptInk } from "../ink";
import { bones } from "./bones";
import { book } from "./book";
import { day } from "./day";
import type { Puts } from "./look";
import type { LookName } from "./names";
import { office } from "./office";
import { quickdraw } from "./quickdraw";

export const PUTS: Readonly<Record<LookName, Puts>> = {
  bones: bones(keptInk()),
  office,
  quickdraw,
  day,
  book,
};
