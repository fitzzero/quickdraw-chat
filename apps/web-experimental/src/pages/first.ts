// What somebody sees of a page before anything has come from the server. The build writes it into the
// page's HTML (written.ts), and its script begins with the same, so it takes over what is there.
import type { Filled } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import type { Framed } from "./addresses";
import { type Around, NOTHING_YET } from "./frame";

/**
 * All that is known by then: the address, the window, and what the device remembers, such as the look
 * that somebody has chosen.
 */
export type Known = Pick<Around, "path" | "isPhone" | "across" | "look" | "awaited" | "chat">;

export const firstOf = <S extends Framed>(screen: Screen<S>, known: Known): Filled =>
  screen.show({ ...screen.start(), around: { ...NOTHING_YET, ...known } }, () => undefined);
