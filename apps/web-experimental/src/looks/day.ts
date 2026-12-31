// The look "Day": the glass of "Quickdraw" in daylight. Its panes are white, and their shadows are blue.
import { dress } from "@fitzzero/quickdraw-ui/solid";
import { glassIn } from "./glass";
import { putsOn } from "./look";

const [INK, DIM] = [0x1d2144ff, 0x4b5280ff];
const [BLUE, VIOLET] = [0x2f8fdcff, 0x6a3df0ff];

export const day = putsOn(
  dress,
  glassIn({
    name: "Day",
    behind: {
      fill: { from: 0xeef1fdff, to: 0xd9def3ff },
      dots: { every: 32, size: 1, ink: 0x8d99cf4d },
    },
    paper: {
      ...{ shade: 0x1d214470, shadow: 0x3f4a8cff, ink: INK, hint: 0x5a628fff },
      ...{ ring: VIOLET, mark: 0x7c4dff40 },
    },
    tree: {
      ...{ trunk: 0x9a80f5ff, "trunk, dark": 0x4a32b8ff },
      ...{ leaves: 0xc3adffff, "leaves, dark": 0x5a3ad6ff },
      ...{ wires: 0x3fa9efff, "wires, dark": 0x2457c9ff },
      ...{ fruits: 0x52bdf5ff, "fruits, dark": 0x2f74e0ff },
      ...{ "light on it": 0xffffffff, "light in it": 0xe8fbff99 },
      ...{ "glow of the wires": 0, "glow of the leaves": 0 },
      "its shadow": 0x3f4a8c3d,
    },
    // ── quickdraw-game:start ──
    snakes: {
      ...{ "snake, first": VIOLET, "snake, second": 0x249fe8ff, "snake, third": 0xe04f6dff },
      ...{ "snake, fourth": 0x5ca62bff, "snake, fifth": 0x8f5cf2ff, "snake, sixth": 0x3b6ee8ff },
      ...{ "snake, eyes": 0xffffffff, "snake, wings": 0xd6effff0, "snake, wingtips": 0x7c52ffd8 },
      ...{ "light on a snake": 0xffffffff, "glow of a snake": 0 },
      ...{ "folds of a snake": 0, "shadow of a snake": 0x3f4a8c52 },
    },
    // ── quickdraw-game:end ──
    atMouse: 0xffffff1c,
    rim: { from: 0x58b7f2c0, via: 0x7f93f080, to: 0x8a5cffc0, goes: "down right" },
    faint: { from: 0x58b7f280, via: 0x8a9af04d, to: 0x8a5cff80, goes: "down right" },
    lit: { from: 0x2f9fe6ff, via: 0x5c74f2ff, to: 0x7a45ffff, goes: "down right" },
    beam: { from: 0x8a5cff40, via: 0x3aa6eed0, to: 0x8a5cff40, goes: "right" },
    ...{ blue: BLUE, violet: VIOLET, glow: 0.55, shadow: 0.5 },
    side: [0xffffffff, 0xf2f5ffff],
    bar: [0xffffffff, 0xf4f6ffff],
    surface: [0xffffffff, 0xf4f6ffff],
    button: [0xffffffff, 0xeaeefdff],
    top: [0xffffffff, 0xf1f4ffff],
    held: [0xe3e8fbff, 0xf4f6ffff],
    off: { fill: 0xeef1faff, edge: 0xc3c9e4ff, ink: 0x626a94ff },
    ...{ deep: 0xffffffff, deepEdge: 0x7f88b8ff },
    ...{ quiet: DIM, hover: 0x6a3df014, press: 0x6a3df026 },
    here: {
      fill: { from: 0x7c4dff3d, to: 0x7c4dff0f, goes: "right" },
      edge: { from: 0x3aa6eeb0, to: 0x7c4dff40, goes: "right" },
      ink: 0x3d1fb0ff,
    },
    chosen: [0x7b4bffff, 0x5a30dcff],
    chosenEdge: [0xd9c8ffff, 0x8f6bffff],
    sign: { fill: 0x6a3df014, edge: 0x6a3df04d, ink: 0x4b2bc4ff },
    me: [0xffffffff, 0xeef1fdff],
    mine: [0xe5dcffff, 0xd8ccffff],
    mineEdge: [0xb9a2ffff, 0x9c80f5ff],
    going: [0xf0ebffff, 0xe9e2ffff],
    goingEdge: [0xd5c8ffff, 0xc5b4fbff],
    code: { fill: 0xf4f6ffff, edge: 0x7f93f059 },
    ...{ gray: 0x5c6bd91f, danger: 0xd0455f99 },
    inks: {
      ...{
        name: 0x4a35c9ff,
        headline: INK,
        title: INK,
        named: INK,
        strong: INK,
        soft: DIM,
        over: 0x5f34e0ff,
      },
      ...{ wrong: 0xb3243aff, onFirst: 0xffffffff, pale: 0x626a94ff },
      ...{ onMine: INK, onMineSoft: 0x4b4180ff },
      ...{ plain: 0x2a2f55ff, comment: 0x5f678fff, string: 0x2f6b1fff, keyword: 0x6d33d6ff },
      ...{ number: 0xa34a0aff, type: 0x0f6a9cff, call: 0x2b57c9ff },
    },
  }),
);
