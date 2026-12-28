// All that this app draws, by the names that people look for. The pages come by themselves, because each
// of them is in the table of addresses. Any other drawing has to be put here, and a test says which one is
// missing.
import type { Drawing } from "@fitzzero/quickdraw-ui/draw";
import type { Skin } from "@fitzzero/quickdraw-ui/skin";
import { type PageLook, type Puts, lookOf } from "../looks/look";
import { OURS } from "../pages/addresses";
import Frame from "../pages/frame-drawing";
import { look as nowhere } from "../pages/nowhere-look";
import { BOARDS } from "./boards";

interface Drawn {
  readonly drawing: Drawing;
  /** What it looks like in this look of the app. */
  readonly wears: (puts: Puts) => Skin;
}
/** What a page adds to a look, it says itself. */
const page = (look: PageLook): Drawn => ({
  drawing: look.drawing,
  wears: (puts) => puts(look),
});
/** What stands around the pages adds nothing: both looks know it. */
const frame = lookOf(Frame, "Frame", { sizes: {}, bones: () => ({}), glass: () => ({}) });

/** A box that several of them have, such as the sidebar, is in the first one's place. */
export async function library(): Promise<Readonly<Record<string, Drawn>>> {
  const pages = Object.values(OURS).map(
    async ({ file, load }) => [file, page((await load()).look)] as const,
  );
  return {
    frame: page(frame),
    ...Object.fromEntries(await Promise.all(pages)),
    "not here": page(nowhere),
    ...BOARDS,
  };
}
