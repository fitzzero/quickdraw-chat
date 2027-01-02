// The look "Day": the glass of "Quickdraw" in daylight. Its panes are white, and their shadows are blue.
import { palette } from "@fitzzero/quickdraw-ui/flesh";
import { dress } from "@fitzzero/quickdraw-ui/solid";
import { glassIn } from "./glass";
import { putsOn } from "./look";

/** Its main colors. What one sees through is a share of one of them, in hundredths. */
const tone = palette({
  ...{ ink: 0x1d2144ff, dim: 0x4b5280ff, pale: 0x626a94ff, shadow: 0x3f4a8cff },
  ...{ blue: 0x2f8fdcff, violet: 0x6a3df0ff, purple: 0x7c4dffff, lilac: 0x8a5cffff },
  ...{ sky: 0x58b7f2ff, lavender: 0x7f93f0ff, indigo: 0x4b2bc4ff },
});

export const day = putsOn(
  dress,
  glassIn({
    name: "Day",
    behind: {
      fill: { from: 0xeef1fdff, to: 0xd9def3ff },
      dots: { every: 32, size: 1, ink: 0x8d99cf4d },
    },
    paper: {
      ...{ shade: tone.ink.at(44), shadow: tone.shadow, ink: tone.ink, hint: 0x5a628fff },
      ...{ ring: tone.violet, mark: tone.purple.at(25) },
    },
    // Our own sketches read these, so they are numbers
    tree: {
      ...{ trunk: 0x9a80f5ff, "trunk, dark": 0x4a32b8ff },
      ...{ leaves: 0xc3adffff, "leaves, dark": 0x5a3ad6ff },
      ...{ wires: 0x3fa9efff, "wires, dark": 0x2457c9ff },
      ...{ fruits: 0x52bdf5ff, "fruits, dark": 0x2f74e0ff },
      ...{ "light on it": 0xffffffff, "light in it": 0xe8fbff99 },
      ...{ "glow of the wires": 0, "glow of the leaves": 0 },
      "its shadow": tone.shadow.at(24).day,
    },
    // ── quickdraw-game:start ──
    snakes: {
      ...{ "snake, first": tone.violet.day, "snake, second": 0x249fe8ff },
      "snake, third": 0xe04f6dff,
      ...{ "snake, fourth": 0x5ca62bff, "snake, fifth": 0x8f5cf2ff, "snake, sixth": 0x3b6ee8ff },
      ...{ "snake, eyes": 0xffffffff, "snake, wings": 0xd6effff0, "snake, wingtips": 0x7c52ffd8 },
      ...{ "light on a snake": 0xffffffff, "glow of a snake": 0 },
      ...{ "folds of a snake": 0, "shadow of a snake": tone.shadow.at(32).day },
    },
    // ── quickdraw-game:end ──
    atMouse: 0xffffff1c,
    rim: { from: 0x58b7f2c0, via: tone.lavender.at(50), to: 0x8a5cffc0, goes: "down right" },
    faint: { from: tone.sky.at(50), via: 0x8a9af04d, to: tone.lilac.at(50), goes: "down right" },
    lit: { from: 0x2f9fe6ff, via: 0x5c74f2ff, to: 0x7a45ffff, goes: "down right" },
    beam: { from: tone.lilac.at(25), via: 0x3aa6eed0, to: tone.lilac.at(25), goes: "right" },
    ...{ blue: tone.blue, violet: tone.violet, glow: 0.55, shadow: 0.5 },
    side: [0xffffffff, 0xf2f5ffff],
    bar: [0xffffffff, 0xf4f6ffff],
    surface: [0xffffffff, 0xf4f6ffff],
    button: [0xffffffff, 0xeaeefdff],
    top: [0xffffffff, 0xf1f4ffff],
    held: [0xe3e8fbff, 0xf4f6ffff],
    off: { fill: 0xeef1faff, edge: 0xc3c9e4ff, ink: tone.pale },
    ...{ deep: 0xffffffff, deepEdge: 0x7f88b8ff },
    ...{ quiet: tone.dim, hover: tone.violet.at(8), press: tone.violet.at(15) },
    here: {
      fill: { from: tone.purple.at(24), to: tone.purple.at(6), goes: "right" },
      edge: { from: 0x3aa6eeb0, to: tone.purple.at(25), goes: "right" },
      ink: 0x3d1fb0ff,
    },
    chosen: [0x7b4bffff, 0x5a30dcff],
    chosenEdge: [0xd9c8ffff, 0x8f6bffff],
    sign: { fill: tone.violet.at(8), edge: tone.violet.at(30), ink: tone.indigo },
    me: [0xffffffff, 0xeef1fdff],
    mine: [0xe5dcffff, 0xd8ccffff],
    mineEdge: [0xb9a2ffff, 0x9c80f5ff],
    going: [0xf0ebffff, 0xe9e2ffff],
    goingEdge: [0xd5c8ffff, 0xc5b4fbff],
    code: { fill: 0xf4f6ffff, edge: tone.lavender.at(35) },
    ...{ gray: 0x5c6bd91f, danger: 0xd0455f99 },
    inks: {
      ...{
        name: 0x4a35c9ff,
        headline: tone.ink,
        title: tone.ink,
        named: tone.ink,
        strong: tone.ink,
        soft: tone.dim,
        over: tone.indigo,
      },
      ...{ wrong: 0xb3243aff, onFirst: 0xffffffff, pale: tone.pale },
      ...{ onMine: tone.ink, onMineSoft: 0x4b4180ff },
      ...{ plain: 0x2a2f55ff, comment: 0x5f678fff, string: 0x2f6b1fff, keyword: 0x6d33d6ff },
      ...{ number: 0xa34a0aff, type: 0x0f6a9cff, call: 0x2b57c9ff },
    },
  }),
);
