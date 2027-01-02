// The look "Quickdraw": glass at night, and light that runs along its edges. By day, its other side is "Day".
import { palette } from "@fitzzero/quickdraw-ui/flesh";
import { dress } from "@fitzzero/quickdraw-ui/solid";
import { glassIn } from "./glass";
import { putsOn } from "./look";

/** Its main colors. What one sees through is a share of one of them, in hundredths. */
const tone = palette({
  ...{ text: 0xe4e9fdff, bright: 0xf3f5ffff, dim: 0xa3adcfff, pale: 0x8790b8ff },
  ...{ blue: 0x7aa2f7ff, violet: 0x7c4dffff, cyan: 0x7dcfffff, lilac: 0xa58cffff, red: 0xff9d94ff },
  // What lies in the page
  deep: 0x0c0d17ff,
  // A button, and what I have written, each from its upper end to its lower one
  ...{ button: 0x2d3257ff, buttonEnd: 0x1f2240ff, mine: 0x5c36c4ff, mineEnd: 0x46289cff },
});

export const quickdraw = putsOn(
  dress,
  glassIn({
    name: "Quickdraw",
    behind: {
      fill: { from: 0x181a2cff, to: 0x0b0c15ff },
      dots: { every: 32, size: 1, ink: tone.blue.at(25) },
    },
    paper: {
      ...{ shade: 0x05060cb8, shadow: 0x000000ff, ink: tone.text, hint: 0x9aa5ceff },
      ...{ ring: tone.cyan, mark: tone.violet.at(50) },
    },
    // Our own sketches read these, so they are numbers
    tree: {
      ...{ trunk: 0x9d7dffff, "trunk, dark": 0x3a2494ff },
      ...{ leaves: 0xc9b2ffff, "leaves, dark": 0x4a2bc4ff },
      ...{ wires: tone.cyan.day, "wires, dark": 0x3e62d8ff },
      ...{ fruits: 0xb4e8ffff, "fruits, dark": 0x5b8cffff },
      ...{ "light on it": 0xffffffff, "light in it": 0xeaffffff },
      ...{ "glow of the wires": tone.cyan.at(24).day, "glow of the leaves": 0x5a35d84d },
      "its shadow": 0,
    },
    // ── quickdraw-game:start ──
    snakes: {
      ...{ "snake, first": tone.violet.day, "snake, second": tone.cyan.day },
      ...{ "snake, third": 0xf7768eff, "snake, fourth": 0x9ece6aff },
      ...{ "snake, fifth": 0xbb9af7ff, "snake, sixth": tone.blue.day },
      ...{ "snake, eyes": 0xffffffff, "snake, wings": 0xbfe8ffd8 },
      "snake, wingtips": tone.violet.at(72).day,
      ...{ "light on a snake": 0xffffffff, "glow of a snake": 0xffffff8c },
      ...{ "folds of a snake": 0, "shadow of a snake": 0 },
    },
    // ── quickdraw-game:end ──
    atMouse: 0x4f5fff1c,
    rim: { from: 0x7dcfffa0, via: tone.blue.at(30), to: 0x9d6bffa0, goes: "down right" },
    faint: { from: tone.cyan.at(32), via: tone.blue.at(15), to: 0x9d6bff52, goes: "down right" },
    lit: { from: 0xa5e3ffff, via: 0x9db2ffff, to: 0xa67cffff, goes: "down right" },
    beam: { from: tone.violet.at(25), via: 0x9fdcffd0, to: tone.violet.at(25), goes: "right" },
    ...{ blue: tone.blue, violet: tone.violet, glow: 1, shadow: 1 },
    side: [0x24284aff, 0x14162aff],
    bar: [0x262a4cff, 0x1a1d35ff],
    surface: [0x2a2e52e6, 0x1c1f39e6],
    button: [tone.button, tone.buttonEnd],
    top: [0x2b2f52ff, 0x191b30ff],
    held: [0x1b1e38ff, 0x2a2e52ff],
    off: { fill: 0x1b1d30ff, edge: 0x3a406899, ink: tone.pale },
    ...{ deep: tone.deep, deepEdge: 0x59628fff },
    ...{ quiet: 0xb4bde2ff, hover: tone.blue.at(14), press: tone.deep.at(60) },
    here: {
      fill: { from: tone.violet.at(50), to: tone.violet.at(10), goes: "right" },
      edge: { from: 0x9fdcffd0, to: tone.violet.at(20), goes: "right" },
      ink: 0xffffffff,
    },
    chosen: [0x7f52ffff, 0x5b2fe0ff],
    chosenEdge: [0xd6c6ffff, 0x8a62ffff],
    sign: { fill: tone.blue.at(12), edge: tone.blue.at(40), ink: 0xc4d3ffff },
    me: [tone.button.at(50), tone.buttonEnd.at(50)],
    mine: [tone.mine, tone.mineEnd],
    mineEdge: [tone.lilac.at(60), tone.violet.at(20)],
    going: [tone.mine.at(40), tone.mineEnd.at(40)],
    goingEdge: [tone.lilac.at(30), tone.violet.at(10)],
    code: { fill: tone.deep.at(85), edge: tone.blue.at(22) },
    ...{ gray: tone.blue.at(10), danger: tone.red.at(50) },
    inks: {
      ...{
        name: 0xd9deffff,
        headline: tone.bright,
        title: tone.bright,
        named: tone.bright,
        strong: tone.bright,
        soft: tone.dim,
        over: 0xc3a6ffff,
      },
      ...{ wrong: tone.red, onFirst: 0xffffffff, pale: tone.pale },
      ...{ onMine: 0xffffffff, onMineSoft: 0xd3c8ffff },
      ...{ plain: 0xc0caf5ff, comment: 0x8a94c4ff, string: 0x9ece6aff, keyword: 0xbb9af7ff },
      ...{ number: 0xff9e64ff, type: tone.cyan, call: tone.blue },
    },
  }),
);
