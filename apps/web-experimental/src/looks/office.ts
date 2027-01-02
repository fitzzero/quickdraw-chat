// The look "Office": bright, flat and calm. White sheets with a thin line around them lie on light gray, and one
// blue says what matters. Any company could have it.
import { dress, palette } from "@fitzzero/quickdraw-ui/flesh";
import { type BoxLook, type Paint, type StandsOut, inks, putsOn } from "./look";

const [NONE, WHITE] = [0, 0xffffffff];
/** Its main colors. What one sees through is a share of one of them, in hundredths. */
const tone = palette({
  ...{ ink: 0x1b2432ff, soft: 0x55606fff, quiet: 0x3b4656ff, pale: 0x69737fff, red: 0xb3261eff },
  // The thin line around a sheet, and a stronger one around what somebody can press
  ...{ line: 0xdfe3e9ff, edge: 0xcfd5ddff },
  ...{ blue: 0x1f5fd0ff, darker: 0x184fb3ff, darkest: 0x123f92ff },
});
/** Where somebody is, and what is as quiet as that. */
const pale: BoxLook = { fill: 0xe9effbff, edge: 0xc5d5f3ff, ink: 0x1a4fadff };

const sheet: BoxLook = { line: 1, fill: WHITE, edge: tone.line };
const top: BoxLook = { ...sheet, shadow: { far: 12, soft: 40, strong: 0.24 } };
const menu: BoxLook = { ...sheet, shadow: { far: 6, soft: 20, strong: 0.18 } };
const first: StandsOut = {
  ...{ line: 1, fill: tone.blue, edge: tone.blue, ink: WHITE },
  hover: { fill: tone.darker, edge: tone.darker, ink: WHITE },
  press: { fill: tone.darkest, edge: tone.darkest, ink: WHITE },
};
const hover = { fill: 0xeceff4ff, ink: tone.ink } as const;
const press = { fill: 0xe1e6eeff } as const;
const can: BoxLook = {
  ...{ line: 1, fill: NONE, edge: NONE, ink: tone.quiet },
  ...{ hover: { ...hover, edge: NONE }, press: { ...press, edge: NONE } },
  on: { ...pale, edge: NONE },
};
const button: StandsOut = {
  ...{ line: 1, fill: WHITE, edge: tone.edge, ink: tone.ink },
  hover: { fill: 0xf1f4f9ff, edge: 0xb9c2ceff, ink: tone.ink },
  press: { fill: 0xe4e9f1ff, edge: 0xb9c2ceff, ink: tone.ink },
  off: { fill: 0xf4f6f8ff, edge: tone.line, ink: tone.pale },
};
const lit = { edge: 0x9db7e8ff, ink: tone.ink } as const;
const thing: StandsOut = {
  ...{ ...sheet, shadow: { far: 1, soft: 2, strong: 0.06 } },
  hover: { ...lit, fill: WHITE, shadow: { far: 3, soft: 12, strong: 0.16 } },
  press: { ...lit, fill: 0xf5f8fdff, shadow: "none" },
};
const red = { edge: 0xd98a83ff, ink: tone.red } as const;
const loud: BoxLook = { fill: tone.ink, ink: WHITE, shadow: { far: 3, soft: 8, strong: 0.3 } };

const BLUE = tone.blue.day;
export const office = putsOn(dress, {
  name: "Office",
  behind: { fill: 0xf4f5f7ff },
  paper: {
    ...{ shade: tone.ink.at(32), shadow: 0x1b2f55ff, ink: tone.ink, hint: 0x626d7bff },
    ...{ ring: tone.blue, mark: tone.blue.at(25) },
  },
  // As flat as all else in this look. Our own sketches read these, so they are numbers
  tree: {
    ...{ trunk: BLUE, "trunk, dark": BLUE, leaves: BLUE, "leaves, dark": BLUE },
    ...{ wires: BLUE, "wires, dark": BLUE, fruits: BLUE, "fruits, dark": BLUE },
    ...{ "light on it": 0, "light in it": 0, "its shadow": 0 },
    ...{ "glow of the wires": 0, "glow of the leaves": 0 },
  },
  // ── quickdraw-game:start ──
  snakes: {
    ...{ "snake, first": 0x8fa7d4ff, "snake, second": 0x7f9bc9ff, "snake, third": 0x88a8c7ff },
    ...{ "snake, fourth": 0x9aa6bcff, "snake, fifth": 0x859ec4ff, "snake, sixth": 0x92a8c2ff },
    ...{ "snake, eyes": 0x4b5b78ff, "snake, wings": 0xd3ddefff, "snake, wingtips": 0xa8bbdfff },
    ...{ "light on a snake": 0, "glow of a snake": 0 },
    ...{ "folds of a snake": 0, "shadow of a snake": 0x1b2f5524 },
  },
  // ── quickdraw-game:end ──
  corners: { round: 8, pill: Infinity },
  kinds: {
    title: { ink: tone.ink },
    picture: pale,
    box: { fill: 0xe6e9eeff },
    ...{ button, link: { ink: tone.quiet, hover, press, on: { fill: pale.fill, ink: pale.ink } } },
    field: { line: 1, fill: WHITE, edge: 0x8792a2ff, hover: { edge: tone.quiet } },
    toggle: {
      ...{ fill: WHITE, edge: 0x5d6878ff, on: { fill: tone.blue, edge: WHITE } },
      off: { fill: 0xf4f6f8ff, edge: 0xb4bcc7ff, ink: tone.pale },
    },
  },
  jobs: {
    ...{ main: {}, bar: sheet, side: sheet, top, menu, card: menu, surface: sheet },
    danger: { ...sheet, edge: 0xe7b3aeff },
    ...{ mine: { ...pale, line: 1 }, going: { ...pale, line: 1, fill: 0xf2f6fdff } },
    code: { ...sheet, fill: 0xf7f8faff },
    ...{ gray: { fill: 0xe6e9eeff }, room: { fill: NONE } },
    ...{ first, second: button, thing, can, open: can, button: { line: 1 }, still: {} },
    away: {
      ...{ ink: red.ink, edge: 0xe7b3aeff },
      ...{ hover: { ...red, fill: 0xfdf3f2ff }, press: { ...red, fill: 0xf8e4e2ff } },
    },
    me: { ...sheet, ...{ hover: { fill: 0xf5f7faff, edge: tone.edge }, press } },
    way: { ...can, on: { fill: NONE, edge: NONE, ink: tone.ink } },
    looks: { ...sheet, shadow: { far: 4, soft: 14, strong: 0.2 } },
    look: { ...can, on: pale },
    ...{ sign: pale, face: { fill: tone.blue, ink: WHITE }, chip: { ...sheet, ink: tone.soft } },
    ...{ loud, logo: { fill: NONE, edge: NONE } },
    // ── quickdraw-game:start ──
    gold: { fill: 0xf7d57aff, ink: 0x4d3700ff },
    silver: { fill: 0xd9dee6ff, ink: tone.ink },
    bronze: { fill: 0xeec7a6ff, ink: 0x5a3010ff },
    you: first,
    // ── quickdraw-game:end ──
    ...inks<Paint>({
      ...{
        name: tone.ink,
        headline: tone.ink,
        title: tone.ink,
        named: tone.ink,
        strong: tone.ink,
        soft: tone.soft,
        over: tone.blue,
        wrong: tone.red,
      },
      ...{ onFirst: WHITE, pale: tone.pale, onMine: tone.ink, onMineSoft: 0x4a5870ff },
      ...{ plain: 0x26303dff, comment: 0x616b79ff, string: 0x256b3aff, keyword: 0x8a2c8fff },
      ...{ number: 0x9a4a07ff, type: 0x1b5f86ff, call: 0x1f55b8ff },
    }),
  },
});
