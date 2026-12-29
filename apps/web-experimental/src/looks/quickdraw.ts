// The look "Quickdraw": dark glass, with light at its edges. It's the one from the garden of
// quickdraw-ui, and it's dark by day as well. What one can press on a page is a thing: it has a side,
// comes toward the mouse, leans a little, and goes in when somebody presses it. Most of the look is
// about kinds of boxes, so a page needs only a few lines of its own.
import type { BoxLook, WholeLook } from "@fitzzero/quickdraw-ui/flesh";
import { dress } from "@fitzzero/quickdraw-ui/solid";
import type { Address } from "@fitzzero/quickdraw-ui/draw";
import type Frame from "../pages/frame-drawing";
import { KINDS, type Looks, MANY, OVER, type Panes, type Puts, aroundOf, merged } from "./look";

const NONE = 0;
const FONT = 'Inter, "SF Pro Display", "Segoe UI Variable Display", system-ui, sans-serif';

/** Light falls on the glass from the top left. There its edge is blue, and violet at the other end. */
const rim = { from: 0x7dcfffa0, via: 0x7aa2f74d, to: 0x9d6bffa0, goes: "down right" } as const;
const faint = { from: 0x7dcfff52, via: 0x7aa2f726, to: 0x9d6bff52, goes: "down right" } as const;
const lit = { from: 0xa5e3ffff, via: 0x9db2ffff, to: 0xa67cffff, goes: "down right" } as const;
/** A thin line of light, the brightest in its middle. */
const beam = { from: 0x7c4dff40, via: 0x9fdcffd0, to: 0x7c4dff40, goes: "right" } as const;
const BLUE = 0x7aa2f7ff;
const VIOLET = 0x7c4dffff;

const pane = { line: 1, shadow: { far: 10, soft: 28, strong: 0.45 } } as const;
const side: BoxLook = { ...pane, fill: { from: 0x24284aff, to: 0x14162aff }, edge: rim };
const bar: BoxLook = { ...pane, fill: { from: 0x262a4cff, to: 0x1a1d35ff }, edge: beam };
/** What lies over a page. */
const top: BoxLook = {
  line: 1,
  fill: { from: 0x2b2f52ff, to: 0x191b30ff },
  edge: rim,
  shadow: { far: 24, soft: 60, strong: 0.7 },
  glow: { soft: 60, strong: 0.28 },
  light: VIOLET,
};
/** What somebody has to hear right now. */
const loud: BoxLook = { ...top, edge: lit, ink: 0xffffffff, glow: { soft: 30, strong: 0.5 } };
/** So much of its side a button shows, so far it comes toward the mouse, and so far it goes in. */
const [SIDE, UP, DOWN] = [{ thick: 5 }, { rises: 4, leans: 3 }, { rises: -3 }] as const;
/** What stands in the bar or in the menu stays flat. When everything rises, nothing does. */
const STILL = { rises: 0, leans: 0 } as const;
const flat: BoxLook = { thick: 0, hover: STILL, press: STILL };
/** As quiet as a link: it only shows itself under the hand. */
const quiet: BoxLook = {
  ...{ line: 1, fill: NONE, edge: NONE, ink: 0xb4bde2ff, glow: "none", shadow: "none", thick: 0 },
  hover: { fill: 0x7aa2f724, edge: NONE, ink: 0xffffffff, glow: "none", ...STILL },
  press: { fill: 0x7aa2f740, edge: NONE, glow: "none", ...STILL },
};
/** The first letter of a name, on a small light, until the face has come. */
const face: BoxLook = {
  ink: 0x14162aff,
  fill: { from: 0x8fdcffff, via: BLUE, to: VIOLET, goes: "down right" },
  glow: { soft: 10, strong: 0.4 },
  light: VIOLET,
};
/** One sees through it, so there's no light around its box. */
const logo: BoxLook = { fill: NONE, glow: "none" };
const soft: BoxLook = { ink: 0xa3adcfff };
/** What one mostly presses on a page. */
const first: BoxLook = {
  ...{ line: 1, ...SIDE },
  fill: { from: 0x7f52ffff, to: 0x5b2fe0ff },
  edge: { from: 0xd6c6ffff, to: 0x8a62ffff },
  ink: 0xffffffff,
  light: VIOLET,
  glow: { soft: 22, strong: 0.6 },
  hover: {
    ...{ edge: { from: 0xffffffff, to: 0xb79dffff }, glow: { far: 1, soft: 34, strong: 0.95 } },
    ...UP,
  },
  press: { fill: { from: 0x5326d6ff, to: 0x6d40f5ff }, glow: { soft: 14, strong: 0.7 }, ...DOWN },
};
const sign: BoxLook = { line: 1, fill: 0x7aa2f71f, edge: 0x7aa2f766, ink: 0xc4d3ffff };
/** One of many, or whatever else stands out from the ground. */
const surface: BoxLook = {
  ...{ line: 1, fill: { from: 0x2a2e52e6, to: 0x1c1f39e6 }, edge: faint },
  shadow: { far: 3, soft: 8, strong: 0.3 },
};
const thing: BoxLook = {
  ...surface,
  ...{ light: BLUE, thick: 6, shadow: { far: 4, soft: 10, strong: 0.35 } },
  hover: {
    ...{ edge: rim, glow: { soft: 20, strong: 0.2 }, shadow: { far: 5, soft: 12, strong: 0.6 } },
    ...{ rises: 5, leans: 3 },
  },
  press: { fill: { from: 0x1c1f39ff, to: 0x282c4fff }, glow: { soft: 10, strong: 0.5 }, ...DOWN },
};
const wrong: BoxLook = { ink: 0xff9d94ff };
const panes: Panes = { surface, side, top, soft, sign, loud, wrong, first, thing, can: quiet };

const frame: { readonly [address in Address<typeof Frame>]?: BoxLook } = {
  "Frame.Sidebar": side,
  "Frame.Sidebar.Head.Logo": logo,
  "Frame.Sidebar.Menu.Chats.Head.Fold": quiet,
  "Frame.Sidebar.Menu.Chats.Latest.Failed.Again": flat,
  "Frame.Sidebar.User.Me": {
    ...{ line: 1, fill: { from: 0x2d325780, to: 0x1f224080 }, edge: faint, glow: "none", thick: 0 },
    hover: { edge: lit, glow: { soft: 18, strong: 0.35 }, ...STILL },
    press: { fill: 0x7aa2f740, ...STILL },
  },
  "Frame.Sidebar.User.Me.Face": face,
  "Frame.Sidebar.User.Me.Called.Email": soft,
  "Frame.Sidebar.User.Slow": soft,
  "Frame.Sidebar.User.Old": soft,
  "Frame.Sidebar.User.Load again": flat,
  "Frame.Page.Header": bar,
  "Frame.Page.Header.Where.Here": quiet,
  "Frame.Page.Header.Standard": quiet,
  "Frame.Page.Header.Details": quiet,
  "Frame.Page.Header.Looks": { line: 1, fill: 0x0c0d17b3, edge: faint },
  "Frame.Page.Header.Looks.Look": {
    ...quiet,
    light: VIOLET,
    on: {
      fill: { from: 0x7f52ffff, to: 0x5b2fe0ff },
      edge: { from: 0xd6c6ffcc, to: 0x8a62ffcc },
      ink: 0xffffffff,
      glow: { soft: 16, strong: 0.5 },
    },
  },
  "Frame.Page.Header.Where.Here.Title": { ink: 0xf3f5ffff },
  "Frame phone.Header": bar,
  "Frame phone.Header.Open": quiet,
  "Frame phone.Header.Logo": logo,
  "Frame phone.Header.Where.Here": quiet,
  "Frame phone.Header.Standard": quiet,
  "Frame phone.Header.Details": quiet,
  "Frame phone.Header.Where.Here.Title": { ink: 0xf3f5ffff },
  "Frame.User menu": top,
  "Frame.User menu.Sign Out": quiet,
  "Frame.Page menu": top,
  "Frame.Lost connection.Reconnecting": loud,
  "Frame.Toast.What happened": loud,
};
/** The frame, and in it the page itself as a pane that one sees through. */
const aroundIn = (main: string | undefined): Looks<BoxLook> =>
  main === undefined
    ? {}
    : {
        ...frame,
        [main]: {
          ...{ line: 1, fill: { from: 0x20244466, to: 0x12142566 }, edge: faint },
        },
      };

const kinds: Looks<BoxLook> = {
  title: { ink: 0xf3f5ffff },
  picture: {
    fill: { from: 0x8fdcffff, via: BLUE, to: VIOLET, goes: "down right" },
    glow: { soft: 18, strong: 0.5 },
    light: VIOLET,
  },
  box: { fill: 0x7aa2f71a },
  button: {
    ...{ line: 1, fill: { from: 0x2d3257ff, to: 0x1f2240ff }, edge: rim, light: BLUE },
    ...{ glow: { soft: 14, strong: 0.22 }, ...SIDE },
    hover: { edge: lit, ink: 0xffffffff, glow: { soft: 24, strong: 0.55 }, ...UP },
    press: { fill: { from: 0x1b1e38ff, to: 0x2a2e52ff }, glow: { soft: 10, strong: 0.6 }, ...DOWN },
    off: { fill: 0x1b1d30ff, edge: 0x3a406899, ink: 0x8790b8ff, glow: "none" },
  },
  link: {
    ...{ line: 1, edge: NONE, ink: 0xb4bde2ff, light: VIOLET },
    hover: { fill: 0x7aa2f724, ink: 0xffffffff },
    press: { fill: 0x7aa2f740 },
    on: {
      fill: { from: 0x7c4dff80, to: 0x7c4dff1a, goes: "right" },
      edge: { from: 0x9fdcffd0, to: 0x7c4dff33, goes: "right" },
      ink: 0xffffffff,
      glow: { soft: 18, strong: 0.35 },
    },
  },
  field: { line: 1, fill: 0x0c0d17ff, edge: 0x59628fff, hover: { edge: BLUE } },
  // The edge is the color of its knob, too
  toggle: {
    ...{ fill: 0x0c0d17ff, edge: 0xb4bde2ff, on: { fill: VIOLET } },
    off: { fill: 0x1b1d30ff, edge: 0x59628fff, ink: 0x8790b8ff },
  },
};

const whole: Omit<WholeLook, "boxes"> = {
  name: "Quickdraw",
  words: { font: FONT, size: 15, weight: 400, line: 22 },
  behind: {
    fill: { from: 0x181a2cff, to: 0x0b0c15ff },
    dots: { every: 32, size: 1, ink: 0x7aa2f740 },
  },
  paper: {
    shade: 0x05060cb8,
    shadow: 0x000000ff,
    ink: 0xe4e9fdff,
    hint: 0x9aa5ceff,
    ring: 0x7dcfffff,
    mark: 0x7c4dff80,
    names: 0xaab4daff,
    depths: [NONE],
  },
  kinds: merged(KINDS, kinds),
  many: MANY,
  over: OVER,
};

export const quickdraw: Puts = ({ drawing, name, main, own }) => {
  const boxes = merged(aroundOf({ name, main }), own.sizes, aroundIn(main), own.glass(panes));
  const look: WholeLook = { ...whole, boxes };
  return dress(drawing, look);
};
