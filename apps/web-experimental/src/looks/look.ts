// What all looks have in common: how large everything is, how much room there is in it, and what each box is
// there for. A page says that once, in one list, and knows no look. A look says in one file what these jobs look
// like: their colors, shadows and light, and how sharp its corners are. So a new look is one new file, and
// nothing moves when somebody takes another one.
//
// Whatever the looks need of quickdraw-ui's types is in here.
import type { Address, Drawing } from "@fitzzero/quickdraw-ui/draw";
import type { BoxLook, Paint, WholeLook } from "@fitzzero/quickdraw-ui/flesh";
import type { Color, Letters, Look, Skin } from "@fitzzero/quickdraw-ui/skin";
import type Frame from "../pages/frame-drawing";

export type { BoxLook, Halo, Paint, Run } from "@fitzzero/quickdraw-ui/flesh";
export type { Color } from "@fitzzero/quickdraw-ui/skin";

/** What a box is there for. */
interface Jobs<L> {
  /** The page itself, below its bar. */
  readonly main: L;
  /** The bar at the top of a page. */
  readonly bar: L;
  /** What stands at a side of the page, from its top to its bottom. */
  readonly side: L;
  /** What opens over a page, and that's darker meanwhile. */
  readonly top: L;
  /** What opens at a button. */
  readonly menu: L;
  /** The only thing on its page. */
  readonly card: L;
  /** What stands out from the ground: one of many, or a few things that belong together. */
  readonly surface: L;
  /** The same for what went wrong, and for what nobody can take back. */
  readonly danger: L;
  /** What I have written myself. */
  readonly mine: L;
  /** The same as long as it's on its way. */
  readonly going: L;
  /** Around code. */
  readonly code: L;
  /** In the place of something that comes in a moment. */
  readonly gray: L;
  /** It only keeps room. */
  readonly room: L;

  /** What one mostly presses on a page. */
  readonly first: L;
  /** The other way to go, beside that. */
  readonly second: L;
  /** Something large that one can press, such as a chat in a list. */
  readonly thing: L;
  /** What one can press as well. It's quiet, and shows itself under the hand. */
  readonly can: L;
  /** The same, with small words in it: one opens something of a list with that. */
  readonly open: L;
  /** A button that holds a sign, and looks like all others. */
  readonly button: L;
  /** A button that stays flat: in the menu, or one that nobody can use yet. */
  readonly still: L;
  /** It takes something away for good. */
  readonly away: L;
  /** My name at the lower end of the sidebar, and where one signs in on the home page. */
  readonly me: L;
  /** It leads to a page, in a bar where little else is. Only its ink says that somebody is there. */
  readonly way: L;
  /** What holds the names of all looks, and each of those. */
  readonly looks: L;
  readonly look: L;

  /** The first letter of somebody's name until their face has come, or a word behind a name. */
  readonly sign: L;
  /** The same for my own face. */
  readonly face: L;
  /** One of a few words that stand beside each other. */
  readonly chip: L;
  /** What somebody has to hear right now. */
  readonly loud: L;
  /** One sees through it, and nothing stands in its place until it has come. */
  readonly logo: L;
  // ── quickdraw-game:start ──
  /** The first three places, and me among the others. */
  readonly gold: L;
  readonly silver: L;
  readonly bronze: L;
  readonly you: L;
  // ── quickdraw-game:end ──
}
/** The same for words: a look only says their color. In the bones that's a number, and in all others also one of a palette. */
export interface Inks<C = Color> {
  /** The app's name, large on its home page. */
  readonly name: C;
  /**
   * The titles of a page and of its parts: a few words of ours, in a line with more room than they need. So a look
   * can have letters of its own for them, and nothing moves.
   */
  readonly headline: C;
  readonly title: C;
  /**
   * What somebody has called something, such as a chat, or the title of a narrow card. In other letters it could take
   * one line more, so these are the same in all looks.
   */
  readonly named: C;
  /** Words that count more, or less. */
  readonly strong: C;
  readonly soft: C;
  /** The small ones above a title, and those that lead on. */
  readonly over: C;
  /** What went wrong. Their size is `wrongWords`. */
  readonly wrong: C;
  /** On what one mostly presses, and there as long as nobody can. */
  readonly onFirst: C;
  readonly pale: C;
  /** On what I have written, and the small ones there. */
  readonly onMine: C;
  readonly onMineSoft: C;
  /** Code, by what each word of it is. */
  readonly plain: C;
  readonly comment: C;
  readonly string: C;
  readonly keyword: C;
  readonly number: C;
  readonly type: C;
  readonly call: C;
}
type Part = "trunk" | "leaves" | "wires" | "fruits";
/**
 * The tree on the home page. Each of its parts has a color where light falls on it, and one where none does. Of the others,
 * how much one sees of a color says how strong that is, so with 0 there's nothing of it. A look that says nothing about the
 * tree gets a drawing in thin lines.
 */
interface TreeColors extends Readonly<Record<Part | `${Part}, dark`, Color>> {
  /** It falls on all that is round. Without it, the tree is flat. */
  readonly "light on it": Color;
  /** It runs through the wires, from the roots into the fruits. */
  readonly "light in it": Color;
  /** It lies on the page, to the right of the tree and below it. */
  readonly "its shadow": Color;
  /** Without a shadow, the wires and the leaves can shine on what is around them. */
  readonly "glow of the wires": Color;
  readonly "glow of the leaves": Color;
}
// ── quickdraw-game:start ──
type SnakeNumber = "first" | "second" | "third" | "fourth" | "fifth" | "sixth";
/**
 * The snakes on the home page, in the order in which they take their colors. Of the last four, how much one sees of a color
 * says how strong that is: whether they look round, shine by themselves, are folded like paper, or throw a shadow. A look
 * without them draws thin lines.
 */
interface SnakeColors extends Readonly<Record<`snake, ${SnakeNumber}`, Color>> {
  readonly "snake, eyes": Color;
  readonly "snake, wings": Color;
  readonly "snake, wingtips": Color;
  readonly "light on a snake": Color;
  readonly "glow of a snake": Color;
  readonly "folds of a snake": Color;
  readonly "shadow of a snake": Color;
}
// ── quickdraw-game:end ──
/** All that a look has to say something about. */
export type Every<L> = Jobs<L> & Readonly<Record<keyof Inks, L>>;
/** The jobs of words, out of their colors. */
export const inks = <C extends Paint>(
  all: Inks<C>,
): Readonly<Record<keyof Inks, { readonly ink: C }>> =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the same names, each with its color
  Object.fromEntries(Object.entries<C>({ ...all }).map(([job, ink]) => [job, { ink }])) as Readonly<
    Record<keyof Inks, { readonly ink: C }>
  >;

type Size = Pick<Look, "pad" | "gap" | "line" | "wide" | "high" | "middle" | "words">;
/** All that a page says about one of its boxes. */
interface Box extends Size {
  readonly job?: keyof Every<unknown>;
  /** So round are its corners at most: a look can have sharper ones. */
  readonly round?: number;
  /** Its ends are half circles, unless a look has sharper corners. */
  readonly pill?: number;
  /** It's a circle in each look. */
  readonly circle?: number;
}
/** By the addresses of boxes, and the compiler knows them. */
export type Boxes<D = Drawing> = { readonly [address in Address<D>]?: Box };
type Named<T> = Readonly<Record<string, T | undefined>>;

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
  readonly boxes: Named<Box>;
}
/** A look puts a page on. */
export type Puts = (page: PageLook) => Skin;

export function lookOf<D extends Drawing>(
  drawing: D,
  name: string | undefined,
  boxes: Boxes<D>,
  /** Without this, it's the page's own `Main`. In some, something else stands beside it. */
  main?: Address<D>,
): PageLook {
  const usual = name === undefined ? undefined : `${name}.Page.Main`;
  return { drawing, name, boxes, main: main ?? usual };
}

/** The same for a page that stands free, such as the home page. It only has what opens of the frame. */
export const freeLookOf = <D extends Drawing>(drawing: D, boxes: Boxes<D>): PageLook => ({
  ...{ drawing, name: undefined, main: undefined },
  boxes: { ...FRAME, ...boxes },
});

/** The letters of each page, in all looks. In others, words would have another width. So only a title can have its own. */
export const LETTERS: Letters = {
  font: 'Inter, "SF Pro Display", "Segoe UI Variable Display", system-ui, sans-serif',
  ...{ size: 15, weight: 400, line: 22 },
};
/** Words that count less. */
export const small = { size: 13, line: 18 } as const;
/** What went wrong stands in the middle, and nothing around it looks like a field or a button. */
export const wrongWords = { middle: true, words: { weight: 600 }, job: "wrong" } as const;
/** A button that is only a sign. One sees its corners under the hand. */
export const only = { round: 12, job: "can" } as const;
/** A title in the middle has all the room beside it, too: its letters can be wider in another look. */
export const inTheMiddle = { middle: true } as const;
/** The title of a page, and what asks something over it. */
export const pageTitle = { words: { size: 28, line: 36, track: -0.6 }, job: "headline" } as const;
export const dialog = { pad: 24, gap: 16, round: 24, job: "top" } as const;

const KINDS = {
  screen: { pad: 12, gap: 12 },
  row: { pad: 0, gap: 12, line: 0 },
  column: { pad: 0, gap: 0, line: 0 },
  box: { round: 10, line: 0 },
  title: { words: { size: 20, weight: 700, line: 28 } },
  text: {},
  // A face, or the letter of a name until it has come, and the logo. Neither has an edge
  picture: { wide: 28, high: 28, round: 8, line: 0, words: { weight: 600 } },
  button: {
    ...{ pad: [8, 16], wide: 44, high: 44, round: 12, middle: true },
    words: { weight: 600 },
  },
  link: { pad: [8, 12], high: 44, round: 12, line: 0 },
  field: { pad: [0, 14], high: 48, round: 12, words: { size: 16 } },
  toggle: { pad: [11, 0], high: 44, line: 1 },
} as const satisfies Named<Box>;
/** One of many. */
const MANY = { pad: [6, 12], round: 12 } as const;
/** What opens over a page stands a little away from its edge. */
export const OVER = { pad: 12, gap: 0, line: 0, fill: 0 } as const;

/**
 * What scrolls is cut off at its edge, and so is the light around whatever stands close to that. So a
 * list has so much room at its sides, and what is around it has as much less.
 */
export const LIGHT = 12;

/** In a look with depth, one sees the side of whatever one can press, below its lower edge. So there's room for that. */
export const APART = 14;

const menu = { pad: 8, gap: 2, round: 18, job: "menu" } as const;
const pill = { pad: [10, 18], pill: 21, middle: true, job: "loud" } as const;
const entry = { middle: false, pad: [8, 12], words: { weight: 400 }, job: "can" } as const;
/** The page where somebody is. It opens the menu with the others. */
const place = { pad: [6, 12], gap: 8, round: 12, job: "can" } as const;
/** It says which look is on, and opens the menu with all of them. */
const lookButton = { pad: [0, 12], gap: 8, round: 12, job: "can" } as const;
const placeName = { words: { weight: 600 }, job: "strong" } as const;
const bar = { round: 20, gap: 4, job: "bar" } as const;
const [gray, soft, logo] = [{ job: "gray" }, { job: "soft" }, { job: "logo" }] as const;

const FRAME: Boxes<typeof Frame> = {
  "Frame.Sidebar": { round: 20, pad: 0, job: "side" },
  "Frame.Sidebar.Head": { pad: [0, 20] },
  "Frame.Sidebar.Head.Logo": logo,
  "Frame.Sidebar.Head.App": { words: { size: 17, weight: 600, line: 24 }, job: "title" },
  "Frame.Sidebar.Menu": { pad: LIGHT, gap: 2 },
  "Frame.Sidebar.Menu.Only here": { pad: [14, 0], gap: 2 },
  "Frame.Sidebar.Menu.Chats": { gap: 2 },
  "Frame.Sidebar.Menu.Chats.Head": { gap: 0 },
  "Frame.Sidebar.Menu.Chats.Head.Fold": only,
  "Frame.Sidebar.Menu.Chats.Latest": { pad: [0, 12], gap: 2 },
  "Frame.Sidebar.Menu.Chats.Latest.Gray chat.Gray line": gray,
  "Frame.Sidebar.Menu.Chats.Latest.Failed.Again": { job: "still" },
  "Frame.Sidebar.Admin menu.Services": { pad: LIGHT, gap: 2 },
  "Frame.Sidebar.Admin menu.Services.Gray service": { pad: [0, 12] },
  "Frame.Sidebar.Admin menu.Services.Gray service.Gray word": gray,
  // Its words begin below those of the services
  "Frame.Sidebar.Admin menu.Below them": { pad: [0, LIGHT] },
  "Frame.Sidebar.Looks": { pad: [0, 12] },
  "Frame.Sidebar.Looks.Some looks": { pad: 0, gap: 0 },
  "Frame.Sidebar.Looks.Some looks.One look": { pad: [8, 12], pill: 22, job: "look" },
  "Frame.Sidebar.User": { pad: 12, gap: 8 },
  "Frame.Sidebar.User.Me": { pad: [8, 12], round: 14, job: "me" },
  "Frame.Sidebar.User.Gray me": { round: 14, ...gray },
  "Frame.Sidebar.User.Me.Face": { circle: 18, job: "face" },
  "Frame.Sidebar.User.Me.Called.Name": { words: { weight: 600, line: 20 } },
  "Frame.Sidebar.User.Me.Called.Email": { words: small, ...soft },
  "Frame.Sidebar.User.Slow": soft,
  "Frame.Sidebar.User.Old": soft,
  "Frame.Sidebar.User.Load again": { job: "still" },
  "Frame.Page": { gap: 12 },
  "Frame.Page.Header": { ...bar, pad: [0, 12] },
  "Frame.Page.Header.Where.Here": place,
  "Frame.Page.Header.Where.Here.Title": placeName,
  "Frame.Page.Header.Where.This chat": { words: { size: 17, line: 24 }, job: "named" },
  "Frame.Page.Header.Where.Gray name": gray,
  "Frame.Page.Header.Look": lookButton,
  "Frame.Page.Header.Look.Half": { words: { size: 20, line: 24 } },
  "Frame.Page.Header.Look.Its name": { words: { weight: 600 } },
  "Frame.Page.Header.Standard": { ...only, pad: [8, 12] },
  "Frame.Page.Header.Standard.Words": { words: { weight: 600 } },
  "Frame.Page.Header.Details": only,
  // So close to each other that a window 320 wide has room for all of them
  "Frame phone.Header": { ...bar, pad: [0, 8] },
  "Frame phone.Header.Open": only,
  "Frame phone.Header.Logo": logo,
  "Frame phone.Header.Where.Here": { ...place, pad: [6, 8], gap: 6 },
  "Frame phone.Header.Where.Here.Title": placeName,
  "Frame phone.Header.Where.This chat": { words: { size: 16, line: 20 }, job: "named" },
  "Frame phone.Header.Where.Gray name": gray,
  "Frame phone.Header.Standard": only,
  "Frame phone.Header.Details": only,
  "Frame.User menu": menu,
  "Frame.User menu.Sign Out": entry,
  "Frame.Page menu": menu,
  "Frame.Look menu": menu,
  "Frame.Look menu.Each look": entry,
  "Frame.Lost connection.Reconnecting": pill,
  "Frame.Toast.What happened": pill,
};
/** What stands around the boxes of a page: the frame, and the room for that page in it. */
const aroundOf = ({ name, main }: PageLook): Named<Box> =>
  name === undefined || main === undefined
    ? {}
    : {
        ...FRAME,
        [`${name}.Page`]: { gap: 12 },
        [main]: { round: 20, pad: 24, gap: 16, job: "main" },
        [`${name} phone.Main`]: { pad: [16, 12] },
      };

/** Several lists of boxes as one, box by box. The last one counts. */
function merged(...all: readonly Named<Box>[]): Readonly<Record<string, Box>> {
  const one: Record<string, Box> = {};
  for (const [name, box] of all.flatMap((boxes) => Object.entries(boxes))) {
    one[name] = { ...one[name], ...box };
  }
  return one;
}

const boxesOf = (page: PageLook) => merged(aroundOf(page), page.boxes);

/** So round is a corner of a look at most, and an end that is a half circle by itself. */
interface Corners {
  readonly round: number;
  readonly pill: number;
}
const AS_THEY_ARE: Corners = { round: Infinity, pill: Infinity };
function cornerOf({ round, pill: end, circle }: Box, most: Corners): Pick<Look, "round"> {
  if (circle !== undefined) return { round: circle };
  if (end !== undefined) return { round: Math.min(end, most.pill) };
  return round === undefined ? {} : { round: Math.min(round, most.round) };
}
/** What a look says about each kind of box, and about each job. */
export interface Worn<L> {
  readonly kinds: Named<L>;
  readonly jobs: Every<L>;
  /** Without these, its corners are as round as the boxes say. */
  readonly corners?: Corners;
}
/** All boxes of a page: as large as in each look, with what this one adds. */
export function boxesIn<L extends Pick<Look, "words">>(
  page: PageLook,
  { kinds, jobs, corners = AS_THEY_ARE }: Worn<L>,
) {
  const sized = (box: Box): Size & Pick<Look, "round"> => {
    const { job: _job, round: _round, pill: _pill, circle: _circle, ...size } = box;
    return { ...size, ...cornerOf(box, corners) };
  };
  const dressed = (box: Box, look: L | undefined) => {
    const size = sized(box);
    if (look === undefined) return size;
    return { ...size, ...look, words: { ...size.words, ...look.words } };
  };
  const each = (
    boxes: Readonly<Record<string, Box>>,
    of: (name: string, box: Box) => L | undefined,
  ) =>
    Object.fromEntries(
      Object.entries(boxes).map(([name, box]) => [name, dressed(box, of(name, box))]),
    );
  return {
    kinds: each(KINDS, (kind) => kinds[kind]),
    many: sized(MANY),
    boxes: each(boxesOf(page), (_name, { job }) => job && jobs[job]),
  };
}
/** Only what a look says about them, by their addresses. */
export const jobsIn = <L>(page: PageLook, jobs: Every<L>): Readonly<Record<string, L>> =>
  Object.fromEntries(
    Object.entries(boxesOf(page)).flatMap(([address, { job }]) =>
      job === undefined ? [] : [[address, jobs[job]]],
    ),
  );

type Touch = NonNullable<BoxLook["hover"]>;
type Touched = Touch & Required<Pick<Touch, "fill" | "edge" | "ink">>;
/**
 * What stands out is a button on one page and a link on another, and each of those looks its own way below the hand. So
 * this says all of it by itself, or something of that would show through.
 */
export interface StandsOut extends BoxLook {
  readonly hover: Touched;
  readonly press: Touched;
}
/** A whole look, with all that quickdraw-ui can draw: colors that run, shadows and light. */
export interface Dress extends Worn<BoxLook> {
  readonly jobs: Every<BoxLook> &
    Readonly<Record<"first" | "second" | "thing" | "away", StandsOut>>;
  readonly name: string;
  /** What each page lies on. */
  readonly behind: WholeLook["behind"];
  readonly paper: Omit<WholeLook["paper"], "names" | "depths" | "things">;
  readonly tree: TreeColors;
  // ── quickdraw-game:start ──
  readonly snakes: SnakeColors;
  // ── quickdraw-game:end ──
  /** A little light goes with the mouse on the home page, behind all that stands there. */
  readonly atMouse?: Color;
}
/** What code calls the color of that light. */
export const AT_MOUSE = "light at the mouse";
/** `dress` is quickdraw-ui's, from `/flesh` or from `/solid`: a flat look doesn't bring along what makes things solid. */
export function putsOn(
  dress: (drawing: Drawing, look: WholeLook) => Skin,
  {
    name,
    behind,
    paper,
    tree,
    // ── quickdraw-game:start ──
    snakes,
    // ── quickdraw-game:end ──
    atMouse = 0,
    ...worn
  }: Dress,
): Puts {
  const whole = {
    ...{ name, behind, words: LETTERS, over: OVER },
    // No page shows the names of its boxes. Each box has only the color that the look gives to it. And whatever code draws
    // finds its colors by their names
    paper: {
      ...paper,
      // The edge of a field, a choice or a switch with something wrong is as red as the words that say so
      alarm: worn.jobs.wrong.ink ?? paper.ink,
      names: paper.hint,
      depths: [0],
      things: {
        ...tree,
        // ── quickdraw-game:start ──
        ...snakes,
        // ── quickdraw-game:end ──
        [AT_MOUSE]: atMouse,
      },
    },
  };
  return (page) => dress(page.drawing, { ...whole, ...boxesIn(page, worn) });
}
