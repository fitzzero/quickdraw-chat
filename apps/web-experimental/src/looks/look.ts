// What all looks have in common: how large everything is, how much room there is in it, and how
// round its corners are. A look only adds colors and light. So nothing moves when somebody takes
// another one, and a page says each of these once.
import type { Address, Drawing } from "@fitzzero/quickdraw-ui/draw";
import type { BoxLook } from "@fitzzero/quickdraw-ui/flesh";
import type { Colors, Look, Off, Skin } from "@fitzzero/quickdraw-ui/skin";
import type Frame from "../pages/frame-drawing";

type Size = Pick<Look, "pad" | "gap" | "round" | "line" | "wide" | "high" | "middle" | "words">;
/** By the addresses of boxes, and the compiler knows them. */
type By<D, L> = { readonly [address in Address<D>]?: L };

/** The few colors of the bones, out of an ink by day or at night. */
export interface Tones {
  /** What stands out from the ground. */
  readonly surface: Colors;
  /** The same, a little stronger, such as what I have written myself. */
  readonly mine: Colors;
  /** What opens over a page. */
  readonly top: Colors;
  readonly quiet: Colors;
  /** The circle with the first letter of a name, and other small signs. */
  readonly sign: Colors;
  /** What somebody has to hear right now. */
  readonly loud: Off;
  /** What went wrong, as plain words. Their size is `wrongWords`. */
  readonly wrong: Colors;
  /** What one can press beside the text, and the one that somebody has chosen. */
  readonly can: Colors;
}
/** The same in the look "Quickdraw", where colors can run, and give light. */
export interface Panes {
  readonly surface: BoxLook;
  /** What stands at a side of the page, from its top to its bottom. */
  readonly side: BoxLook;
  readonly top: BoxLook;
  readonly soft: BoxLook;
  readonly sign: BoxLook;
  readonly loud: BoxLook;
  readonly wrong: BoxLook;
  /** What one mostly presses on a page. */
  readonly first: BoxLook;
  /** Something large that one can press, such as a chat in a list. It's a thing with a side, as each button is. */
  readonly thing: BoxLook;
  /** A button that is only a sign: it shows itself under the hand. */
  readonly can: BoxLook;
}
/** What the frame, or a page, says about its own boxes. */
export interface Own<D = Drawing> {
  readonly sizes: By<D, Size>;
  readonly bones: (tones: Tones) => By<D, Colors>;
  readonly glass: (panes: Panes) => By<D, BoxLook>;
}
/** A page with all that it says about its looks. */
export interface PageLook {
  readonly drawing: Drawing;
  /**
   * What its page on a desk is called in the frame. The one on a phone has the same name and "phone"
   * behind it. A page without the frame has no name here.
   */
  readonly name: string | undefined;
  /** Where its main part is on a desk. */
  readonly main: string | undefined;
  readonly own: Own<unknown>;
}
/** A look puts a page on. */
export type Puts = (page: PageLook) => Skin;

export function lookOf<D extends Drawing>(
  drawing: D,
  name: string | undefined,
  own: Own<D>,
  /** Without this, it's the page's own `Main`. In some, something else stands beside it. */
  main?: Address<D>,
): PageLook {
  const usual = name === undefined ? undefined : `${name}.Page.Main`;
  return { drawing, name, own, main: main ?? usual };
}

/** Words that count less. */
export const small = { size: 13, line: 18 } as const;
/** What went wrong stands in the middle, and nothing around it looks like a field or a button. */
export const wrongWords = { middle: true, words: { weight: 600 } } as const;

export const KINDS = {
  screen: { pad: 12, gap: 12 },
  row: { pad: 0, gap: 12, line: 0 },
  column: { pad: 0, gap: 0, line: 0 },
  box: { round: 10, line: 0 },
  title: { words: { size: 20, weight: 700, line: 28 } },
  text: {},
  // A face, or the letter of a name until it has come, and the logo. Neither has an edge
  picture: { wide: 28, high: 28, round: 8, line: 0, crossed: false, words: { weight: 600 } },
  button: {
    ...{ pad: [8, 16], wide: 44, high: 44, round: 12, middle: true },
    words: { weight: 600 },
  },
  link: { pad: [8, 12], high: 44, round: 12, line: 0 },
  field: { pad: [0, 14], high: 48, round: 12, words: { size: 16 } },
  toggle: { pad: [11, 0], high: 44, line: 1 },
} as const satisfies Skin["kinds"];
/** One of many. */
export const MANY = { pad: [6, 12], round: 12 } as const;
/** What opens over a page stands a little away from its edge. */
export const OVER = { pad: 12, gap: 0, line: 0, fill: 0 } as const;

/**
 * What scrolls is cut off at its edge, and so is the light around whatever stands close to that. So a
 * list has so much room at its sides, and what is around it has as much less.
 */
export const LIGHT = 12;

/** In a look with depth, one sees the side of whatever one can press, below its lower edge. So there's room for that. */
export const APART = 14;

const menu: Size = { pad: 8, gap: 2, round: 18 };
const pill: Size = { pad: [10, 18], round: 21 };
const entry: Size = { middle: false, pad: [8, 12], words: { weight: 400 } };
/** A button that is only a sign. One sees its corners under the hand. */
export const only: Size = { round: 12 };
/** The page where somebody is. It opens the menu with the others. */
const place: Size = { pad: [6, 12], gap: 8, round: 12 };

const FRAME: By<typeof Frame, Size> = {
  "Frame.Sidebar": { round: 20, pad: 0 },
  "Frame.Sidebar.Head": { pad: [0, 20] },
  "Frame.Sidebar.Head.App": { words: { size: 17, weight: 600, line: 24 } },
  "Frame.Sidebar.Menu": { pad: LIGHT, gap: 2 },
  "Frame.Sidebar.Menu.Only here": { pad: [14, 0], gap: 2 },
  "Frame.Sidebar.Menu.Chats": { gap: 2 },
  "Frame.Sidebar.Menu.Chats.Head": { gap: 0 },
  "Frame.Sidebar.Menu.Chats.Head.Fold": only,
  "Frame.Sidebar.Menu.Chats.Latest": { pad: [0, 12], gap: 2 },
  "Frame.Sidebar.User": { pad: 12, gap: 8 },
  "Frame.Sidebar.User.Me": { pad: [8, 12], round: 14 },
  "Frame.Sidebar.User.Gray me": { round: 14 },
  "Frame.Sidebar.User.Me.Face": { round: 18 },
  "Frame.Sidebar.User.Me.Called.Name": { words: { weight: 600, line: 20 } },
  "Frame.Sidebar.User.Me.Called.Email": { words: small },
  "Frame.Page.Header.Looks": { pad: 3, gap: 2, round: 25 },
  "Frame.Page.Header.Looks.Look": { pad: [8, 16], round: 22, words: { size: 14, weight: 600 } },
  "Frame.Page": { gap: 12 },
  "Frame.Page.Header": { round: 20, pad: [0, 12], gap: 4 },
  "Frame.Page.Header.Where.Here": place,
  "Frame.Page.Header.Where.Here.Title": { words: { weight: 600 } },
  "Frame.Page.Header.Where.This chat": { words: { size: 17, line: 24 } },
  "Frame.Page.Header.Standard": { round: 12, pad: [8, 12] },
  "Frame.Page.Header.Standard.Words": { words: { weight: 600 } },
  "Frame.Page.Header.Details": only,
  // So close to each other that a window 360 wide has room for all of them
  "Frame phone.Header": { round: 20, pad: [0, 8], gap: 4 },
  "Frame phone.Header.Open": only,
  "Frame phone.Header.Where.Here": { ...place, pad: [6, 8], gap: 6 },
  "Frame phone.Header.Where.Here.Title": { words: { weight: 600 } },
  "Frame phone.Header.Where.This chat": { words: { size: 16, line: 20 } },
  "Frame phone.Header.Standard": { round: 12, pad: 8 },
  "Frame phone.Header.Details": only,
  "Frame.User menu": menu,
  "Frame.User menu.Sign Out": entry,
  "Frame.Page menu": menu,
  "Frame.Lost connection.Reconnecting": pill,
  "Frame.Toast.What happened": pill,
};
export type Looks<L> = Readonly<Record<string, L | undefined>>;
/** Several looks as one, box by box. The last one counts. */
export function merged<L extends object>(...all: readonly Looks<L>[]): Record<string, L> {
  const one: Record<string, L> = {};
  for (const looks of all) {
    for (const [name, look] of Object.entries(looks)) {
      if (look !== undefined) one[name] = { ...one[name], ...look };
    }
  }
  return one;
}
/** What stands around the boxes of a page: the frame, and the room for that page in it. */
export const aroundOf = ({ name, main }: Pick<PageLook, "name" | "main">): Looks<Size> =>
  name === undefined || main === undefined
    ? {}
    : {
        ...FRAME,
        [`${name}.Page`]: { gap: 12 },
        [main]: { round: 20, pad: 24, gap: 16 },
        [`${name} phone.Main`]: { pad: [16, 12] },
      };
