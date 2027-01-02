// The look "Book": sheets of paper on a warm page, dark blue and red ink, and the letters of a book in its
// titles. What one can press is a small piece of paper, which comes off the page below the hand.
//
// Only a few words of ours that have a line for themselves have those. All others keep the letters of the other
// looks, or whatever is as wide as its words would move, and what somebody has written would take other lines.
import { palette } from "@fitzzero/quickdraw-ui/flesh";
import { dress } from "@fitzzero/quickdraw-ui/solid";
import {
  type BoxLook,
  type Color,
  LETTERS,
  type Paint,
  type Run,
  type StandsOut,
  inks,
  putsOn,
} from "./look";

const NONE = 0;
/** Its main colors. What one sees through is a share of one of them, in hundredths. */
const tone = palette({
  ...{ ink: 0x2b2a3aff, soft: 0x5a5262ff, pale: 0x766c62ff, navy: 0x27395cff },
  // Red, the same on darker paper below the hand, and what one reads on it
  ...{ red: 0xa83528ff, darkRed: 0x8f2a1fff, onRed: 0xfff6e8ff },
  // Paper: the brightest one comes first
  ...{
    bright: 0xfffdf7ff,
    cream: 0xfdf8ecff,
    tan: 0xead9b4ff,
    line: 0xcfbd96ff,
    brown: 0x8a5a3aff,
  },
});
const lettersOf = (name: string) => `"${name}", "Iowan Old Style", Georgia, "Noto Serif", serif`;
/** So close to each other that a title is about as wide as in the letters of the other looks. */
const LARGE = { font: lettersOf("Book large"), track: -1 };
const SMALL = { font: lettersOf("Book small"), track: -0.2 };

/** One sheet, which gets a little darker toward its lower end. */
const sheet = (from: Color, to: Color): Run => ({ from, to });
const page: BoxLook = {
  ...{ line: 1, fill: sheet(0xfffbf2ff, 0xfbf3e1ff), edge: 0xdccba6ff },
  shadow: { far: 2, soft: 5, strong: 0.22 },
};
const strip: BoxLook = {
  ...{ line: 1, fill: sheet(0xf4e0b8ff, 0xead2a2ff), edge: 0xd8bf8cff },
  shadow: { far: 4, soft: 12, strong: 0.26 },
};
const top: BoxLook = {
  ...{ line: 1, fill: sheet(0xfffbf2ff, 0xfaf0dbff), edge: tone.line },
  shadow: { far: 18, soft: 44, strong: 0.5 },
};
const menu: BoxLook = { ...top, shadow: { far: 8, soft: 22, strong: 0.38 } };
/** So far a piece of paper comes off the page below the hand, and so far one can press it down. */
const [THICK, UP, DOWN] = [{ thick: 2 }, { rises: 4, leans: 2 }, { rises: -2 }] as const;
/** Below the hand it's bright, and pressed down it's as close to the page as that goes. */
const up = (far: number, soft: number, strong: number) => ({
  ...{ fill: tone.bright, shadow: { far, soft, strong }, ...UP },
});
const down = { shadow: { far: 1, soft: 2, strong: 0.3 }, ...DOWN } as const;
const thing: StandsOut = {
  ...{ ...page, ...THICK, shadow: { far: 3, soft: 8, strong: 0.28 } },
  hover: { ...up(7, 18, 0.36), edge: tone.line, ink: tone.ink },
  press: { ...down, fill: 0xf8eed8ff, edge: tone.line, ink: tone.ink },
};
const button: StandsOut = {
  ...{ line: 1, fill: tone.cream, edge: tone.line, ink: tone.ink, ...THICK },
  shadow: { far: 2, soft: 5, strong: 0.32 },
  hover: { ...up(5, 12, 0.4), edge: tone.line, ink: tone.red },
  press: { ...down, fill: 0xf6ebd2ff, edge: tone.line, ink: tone.ink },
  off: { fill: 0xf3e8d0ff, edge: 0xdccdaaff, ink: tone.pale, shadow: "none" },
};
const first: StandsOut = {
  ...{ ...button, fill: tone.red, edge: 0x8a271cff, ink: tone.onRed },
  hover: { ...up(5, 12, 0.45), fill: 0xb23c2eff, edge: 0x8a271cff, ink: 0xffffffff },
  press: { ...down, fill: 0x94301fff, edge: 0x7a2015ff, ink: tone.onRed },
};
const red = { edge: 0xcf8f80ff, ink: tone.red } as const;
const STILL = { rises: 0, leans: 0, shadow: "none" } as const;
const can: BoxLook = {
  ...{ line: 1, fill: NONE, edge: NONE, ink: tone.ink, thick: 0, shadow: "none" },
  hover: { fill: tone.brown.at(12), edge: NONE, ink: tone.darkRed, ...STILL },
  press: { fill: tone.brown.at(20), edge: NONE, ink: tone.ink, ...STILL },
  on: { fill: tone.cream, edge: tone.line, ink: tone.red },
};
const sign: BoxLook = { line: 1, fill: 0xf1e2c0ff, edge: tone.line, ink: 0x5c4416ff };

export const book = putsOn(dress, {
  name: "Book",
  behind: { fill: { from: 0xfdebceff, via: 0xf5e4c4ff, to: 0xe6d5b3ff, goes: "down right" } },
  paper: {
    ...{ shade: 0x3a26187a, shadow: 0x5a3a1cff, ink: tone.ink, hint: 0x6f6458ff },
    ...{ ring: tone.red, mark: 0xd9a44159 },
  },
  // Our own sketches read these, so they are numbers
  tree: {
    ...{ trunk: 0xa8734cff, "trunk, dark": 0x5a3620ff },
    ...{ leaves: 0xa9c064ff, "leaves, dark": 0x2f5a34ff },
    ...{ wires: 0xe0ad4aff, "wires, dark": 0x9a621aff },
    ...{ fruits: 0xd9633cff, "fruits, dark": 0x8f2f1dff },
    ...{ "light on it": 0xffffff80, "light in it": 0 },
    ...{ "glow of the wires": 0, "glow of the leaves": 0 },
    "its shadow": 0x5a3c205c,
  },
  // ── quickdraw-game:start ──
  snakes: {
    ...{ "snake, first": tone.red.day, "snake, second": 0x2f6f6aff, "snake, third": 0xd08a1eff },
    ...{ "snake, fourth": tone.navy.day, "snake, fifth": 0x7a3b6bff, "snake, sixth": 0x5e7a34ff },
    ...{ "snake, eyes": tone.cream.day, "snake, wings": 0xf4e3bdff, "snake, wingtips": 0xd08a1eff },
    ...{ "light on a snake": 0xffffffa6, "glow of a snake": 0 },
    ...{ "folds of a snake": 0xfff5dc6b, "shadow of a snake": 0x5a3c2066 },
  },
  // ── quickdraw-game:end ──
  corners: { round: 4, pill: 3 },
  kinds: {
    title: { ink: tone.ink, words: SMALL },
    picture: sign,
    box: { fill: tone.brown.at(15) },
    button,
    link: { ...can, ink: tone.soft },
    field: { line: 1, fill: tone.bright, edge: 0x9a855cff, hover: { edge: tone.navy } },
    toggle: {
      ...{ fill: tone.bright, edge: 0x6b5a40ff, on: { fill: tone.red, edge: tone.cream } },
      off: { fill: 0xf3e8d0ff, edge: 0xb9a67fff, ink: tone.pale },
    },
  },
  jobs: {
    ...{ main: {}, bar: strip, side: strip, top, menu, card: menu, surface: page },
    danger: { ...page, edge: 0xcf8f80ff },
    mine: { ...page, fill: sheet(0xe3ebe4ff, 0xd5e1d8ff), edge: 0xa9c0afff },
    going: { ...page, fill: sheet(0xf0f3ecff, 0xe8ede4ff), edge: 0xc9d5c8ff },
    code: { line: 1, fill: tone.navy, edge: 0x7f90b3ff, shadow: { far: 2, soft: 6, strong: 0.35 } },
    ...{ gray: { fill: tone.brown.at(15) }, room: { fill: NONE } },
    ...{ first, second: button, thing, can, open: can, button: { line: 1, ...THICK } },
    still: { thick: 0, hover: STILL, press: STILL },
    away: {
      ...red,
      ...{ hover: { ...red, fill: tone.bright }, press: { ...red, fill: 0xf6ebd2ff } },
    },
    me: {
      ...{
        ...can,
        fill: tone.cream.at(70),
        edge: 0xd8bf8cff,
        hover: { ...can.hover, fill: tone.cream },
      },
      press: { fill: 0xf3e6c8ff, ...STILL },
    },
    way: { ...can, ink: tone.soft, on: { fill: NONE, edge: NONE, ink: tone.ink } },
    ...{ looks: { ...strip, shadow: { far: 4, soft: 14, strong: 0.4 } }, look: can },
    ...{
      sign,
      face: { fill: tone.navy, ink: tone.cream },
      chip: { ...sign, fill: tone.tan, ink: tone.ink },
    },
    loud: { ...first, thick: 0, shadow: { far: 3, soft: 8, strong: 0.4 } },
    logo: { fill: NONE, line: 0 },
    // ── quickdraw-game:start ──
    gold: { fill: 0xe0ad3fff, ink: 0x3a2804ff, line: 1, edge: 0xb8842aff },
    silver: { fill: 0xcfd0ccff, ink: tone.ink, line: 1, edge: 0xa3a49fff },
    bronze: { fill: 0xd99a63ff, ink: 0x3f1f08ff, line: 1, edge: 0xb07440ff },
    you: { line: 1, fill: tone.navy, edge: tone.navy, ink: tone.cream },
    // ── quickdraw-game:end ──
    ...inks<Paint>({
      ...{
        name: tone.navy,
        headline: tone.ink,
        title: tone.ink,
        named: tone.ink,
        strong: tone.ink,
        soft: tone.soft,
        over: tone.red,
      },
      ...{ wrong: 0xa02c20ff, onFirst: tone.onRed, pale: tone.pale },
      ...{ onMine: tone.ink, onMineSoft: 0x47584dff },
      ...{ plain: 0xf3ead6ff, comment: 0xb9c3d6ff, string: 0xf0c987ff, keyword: 0xf2a28fff },
      ...{ number: 0xf0c987ff, type: 0xa9d6cfff, call: 0xcfdcf7ff },
    }),
    // On the smallest phone, too, it stands in one line
    name: { ink: tone.navy, words: { ...LARGE, size: 52 } },
    headline: { ink: tone.ink, words: LARGE },
    title: { ink: tone.ink, words: SMALL },
    named: { ink: tone.ink, words: { font: LETTERS.font, track: 0 } },
  },
});
