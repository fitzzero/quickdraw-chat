// The look "Quickdraw": dark glass, with light at its edges. It's the one from the garden of
// quickdraw-ui, and it's dark by day as well. Most of it is about kinds of boxes, so a page needs
// only a few lines of its own.
import { type BoxLook, type WholeLook, dress } from "@fitzzero/quickdraw-ui/flesh";
import type Frame from "../pages/frame-drawing";
import { FRAME, KINDS, MANY, OVER, type Own, type Puts, pageOf } from "./look";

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
/** As quiet as a link: it only shows itself under the hand. */
const quiet: BoxLook = {
  ...{ line: 1, fill: NONE, edge: NONE, ink: 0xb4bde2ff, glow: "none", shadow: "none" },
  hover: { fill: 0x7aa2f724, edge: NONE, ink: 0xffffffff, glow: "none" },
  press: { fill: 0x7aa2f740, edge: NONE, glow: "none" },
};
/** The first letter of a name, on a small light. */
const face: BoxLook = {
  fill: { from: 0x8fdcffff, via: BLUE, to: VIOLET, goes: "down right" },
  glow: { soft: 10, strong: 0.4 },
  light: VIOLET,
};
const soft: BoxLook = { ink: 0xa3adcfff };

const frame: Own<typeof Frame>["glass"] = {
  "Frame.Sidebar": { ...pane, fill: { from: 0x24284aff, to: 0x14162aff }, edge: rim },
  "Frame.Sidebar.Menu.Chats.Head.Fold": quiet,
  "Frame.Sidebar.User.Me": {
    ...{ line: 1, fill: { from: 0x2d325780, to: 0x1f224080 }, edge: faint, glow: "none" },
    hover: { edge: lit, glow: { soft: 18, strong: 0.35 } },
    press: { fill: 0x7aa2f740 },
  },
  "Frame.Sidebar.User.Me.Face": face,
  "Frame.Sidebar.User.Me.Face.Letter": { ink: 0x14162aff },
  "Frame.Sidebar.User.Me.Called.Email": soft,
  "Frame.Sidebar.User.Wait": soft,
  "Frame.Sidebar.User.Slow": soft,
  "Frame.Page.Bar": bar,
  "Frame.Page.Bar.Where.Here": quiet,
  "Frame.Page.Bar.Looks": { line: 1, fill: 0x0c0d17b3, edge: faint },
  "Frame.Page.Bar.Looks.Look": {
    ...quiet,
    light: VIOLET,
    on: {
      fill: { from: 0x7f52ffff, to: 0x5b2fe0ff },
      edge: { from: 0xd6c6ffcc, to: 0x8a62ffcc },
      ink: 0xffffffff,
      glow: { soft: 16, strong: 0.5 },
    },
  },
  "Frame.Page.Bar.Where.Here.Title": { ink: 0xf3f5ffff },
  "Frame phone.Bar": bar,
  "Frame phone.Bar.Open": quiet,
  "Frame phone.Bar.Where.Here": quiet,
  "Frame phone.Bar.Where.Here.Title": { ink: 0xf3f5ffff },
  "Frame.User menu.About me": top,
  "Frame.User menu.About me.Sign Out": quiet,
  "Frame.Page menu.Pages": top,
  "Frame.Lost connection.Reconnecting": loud,
  "Frame.Toast.What happened": loud,
};
/** The page itself is a pane, and one sees through it. */
const pageGlass = (name: string): Readonly<Record<string, BoxLook>> => ({
  [`${name}.Page.Main`]: { line: 1, fill: { from: 0x20244466, to: 0x12142566 }, edge: faint },
});

type Looks = Readonly<Record<string, BoxLook | undefined>>;
/** Several looks as one, box by box. */
function merged(...all: readonly Looks[]): Record<string, BoxLook> {
  const names = new Set(all.flatMap((looks) => Object.keys(looks)));
  return Object.fromEntries(
    [...names].map((name) => [
      name,
      Object.assign({}, ...all.map((looks) => looks[name])) as BoxLook,
    ]),
  );
}

const kinds: Looks = {
  title: { ink: 0xf3f5ffff },
  picture: {
    fill: { from: 0x8fdcffff, via: BLUE, to: VIOLET, goes: "down right" },
    glow: { soft: 18, strong: 0.5 },
    light: VIOLET,
  },
  box: { fill: 0x7aa2f71a },
  button: {
    ...{ line: 1, fill: { from: 0x2d3257ff, to: 0x1f2240ff }, edge: rim, light: BLUE },
    glow: { soft: 14, strong: 0.22 },
    hover: { edge: lit, ink: 0xffffffff, glow: { soft: 24, strong: 0.55 } },
    press: { fill: { from: 0x1b1e38ff, to: 0x2a2e52ff }, glow: { soft: 10, strong: 0.6 } },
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

export const quickdraw: Puts = ({ drawing, name, own }) => {
  const boxes = merged(FRAME, pageOf(name), own.sizes, frame, pageGlass(name), own.glass);
  const look: WholeLook = { ...whole, boxes };
  return dress(drawing, look);
};
