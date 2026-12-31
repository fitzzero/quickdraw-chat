// The look "Quickdraw": glass at night, and light that runs along its edges. By day, its other side is "Day".
import { dress } from "@fitzzero/quickdraw-ui/solid";
import { glassIn } from "./glass";
import { putsOn } from "./look";

const BLUE = 0x7aa2f7ff;
const VIOLET = 0x7c4dffff;
const [TEXT, BRIGHT, DIM] = [0xe4e9fdff, 0xf3f5ffff, 0xa3adcfff];

export const quickdraw = putsOn(
  dress,
  glassIn({
    name: "Quickdraw",
    behind: {
      fill: { from: 0x181a2cff, to: 0x0b0c15ff },
      dots: { every: 32, size: 1, ink: 0x7aa2f740 },
    },
    paper: {
      ...{ shade: 0x05060cb8, shadow: 0x000000ff, ink: TEXT, hint: 0x9aa5ceff },
      ...{ ring: 0x7dcfffff, mark: 0x7c4dff80 },
    },
    tree: {
      ...{ trunk: 0x9d7dffff, "trunk, dark": 0x3a2494ff },
      ...{ leaves: 0xc9b2ffff, "leaves, dark": 0x4a2bc4ff },
      ...{ wires: 0x7dcfffff, "wires, dark": 0x3e62d8ff },
      ...{ fruits: 0xb4e8ffff, "fruits, dark": 0x5b8cffff },
      ...{ "light on it": 0xffffffff, "light in it": 0xeaffffff },
      ...{ "glow of the wires": 0x7dcfff3d, "glow of the leaves": 0x5a35d84d },
      "its shadow": 0,
    },
    // ── quickdraw-game:start ──
    snakes: {
      ...{ "snake, first": VIOLET, "snake, second": 0x7dcfffff, "snake, third": 0xf7768eff },
      ...{ "snake, fourth": 0x9ece6aff, "snake, fifth": 0xbb9af7ff, "snake, sixth": BLUE },
      ...{ "snake, eyes": 0xffffffff, "snake, wings": 0xbfe8ffd8, "snake, wingtips": 0x7c4dffb8 },
      ...{ "light on a snake": 0xffffffff, "glow of a snake": 0xffffff8c },
      ...{ "folds of a snake": 0, "shadow of a snake": 0 },
    },
    // ── quickdraw-game:end ──
    atMouse: 0x4f5fff1c,
    rim: { from: 0x7dcfffa0, via: 0x7aa2f74d, to: 0x9d6bffa0, goes: "down right" },
    faint: { from: 0x7dcfff52, via: 0x7aa2f726, to: 0x9d6bff52, goes: "down right" },
    lit: { from: 0xa5e3ffff, via: 0x9db2ffff, to: 0xa67cffff, goes: "down right" },
    beam: { from: 0x7c4dff40, via: 0x9fdcffd0, to: 0x7c4dff40, goes: "right" },
    ...{ blue: BLUE, violet: VIOLET, glow: 1, shadow: 1 },
    side: [0x24284aff, 0x14162aff],
    bar: [0x262a4cff, 0x1a1d35ff],
    surface: [0x2a2e52e6, 0x1c1f39e6],
    button: [0x2d3257ff, 0x1f2240ff],
    top: [0x2b2f52ff, 0x191b30ff],
    held: [0x1b1e38ff, 0x2a2e52ff],
    off: { fill: 0x1b1d30ff, edge: 0x3a406899, ink: 0x8790b8ff },
    ...{ deep: 0x0c0d17ff, deepEdge: 0x59628fff },
    ...{ quiet: 0xb4bde2ff, hover: 0x7aa2f724, press: 0x0c0d1799 },
    here: {
      fill: { from: 0x7c4dff80, to: 0x7c4dff1a, goes: "right" },
      edge: { from: 0x9fdcffd0, to: 0x7c4dff33, goes: "right" },
      ink: 0xffffffff,
    },
    chosen: [0x7f52ffff, 0x5b2fe0ff],
    chosenEdge: [0xd6c6ffff, 0x8a62ffff],
    sign: { fill: 0x7aa2f71f, edge: 0x7aa2f766, ink: 0xc4d3ffff },
    me: [0x2d325780, 0x1f224080],
    mine: [0x5c36c4ff, 0x46289cff],
    mineEdge: [0xa58cff99, 0x7c4dff33],
    going: [0x5c36c466, 0x46289c66],
    goingEdge: [0xa58cff4d, 0x7c4dff1a],
    code: { fill: 0x0c0d17d9, edge: 0x7aa2f738 },
    ...{ gray: 0x7aa2f71a, danger: 0xff9d9480 },
    inks: {
      ...{
        name: 0xd9deffff,
        headline: BRIGHT,
        title: BRIGHT,
        named: BRIGHT,
        strong: BRIGHT,
        soft: DIM,
        over: 0xc3a6ffff,
      },
      ...{ wrong: 0xff9d94ff, onFirst: 0xffffffff, pale: 0x8790b8ff },
      ...{ onMine: 0xffffffff, onMineSoft: 0xd3c8ffff },
      ...{ plain: 0xc0caf5ff, comment: 0x8a94c4ff, string: 0x9ece6aff, keyword: 0xbb9af7ff },
      ...{ number: 0xff9e64ff, type: 0x7dcfffff, call: BLUE },
    },
  }),
);
