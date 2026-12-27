// Every look, and the bones in every ink. Only the build takes all of them (written.ts): a browser loads
// the one that somebody has chosen (kept.ts).
import { INKS, ink as inkOf } from "@fitzzero/quickdraw-ui/skin";
import { bones } from "./bones";
import { type LookName, barsIn } from "./kept";
import type { Puts } from "./look";
import { quickdraw } from "./quickdraw";

interface Dressed {
  /** The name of the ink, or of the class that the page's HTML has in the other look (pages.html). */
  readonly name: string;
  readonly look: LookName;
  readonly puts: Puts;
  /** The color of the bar that a phone's browser has, by day and at night. */
  readonly bars: readonly [day: string, night: string];
}
/** The first one is what everybody sees who has chosen nothing. */
export const EVERY_LOOK: readonly Dressed[] = [
  ...INKS.map((ink) => ({
    ...({ name: ink.name, look: "bones" } as const),
    ...{ puts: bones(ink), bars: barsIn("bones", ink) },
  })),
  {
    ...({ name: "glass", look: "quickdraw" } as const),
    ...{ puts: quickdraw, bars: barsIn("quickdraw", inkOf("bone")) },
  },
];
