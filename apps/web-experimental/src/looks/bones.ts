// The look "Bones": the chosen ink without the names of the boxes, and with few lines. The sidebar and
// the bar are quiet surfaces, and what one can press only shows itself under the hand. It's the only look
// with two sides: an ink has colors for the day and for the night.
import {
  type Colors,
  type Ink,
  type Look,
  type Shades,
  type Skin,
  inked,
  withoutNames,
} from "@fitzzero/quickdraw-ui/skin";
import { groundsOf, keptInk } from "../ink";
import type { Loaded } from "./kept";
import { type Every, LETTERS, OVER, type Puts, boxesIn, inks, jobsIn } from "./look";

const NONE = 0;
/** The same color, and one sees through it. */
const through = (color: number, seen: number): number => ((color & 0xffffff00) | seen) >>> 0;
const pale = (color: number): number => through(color, 0x60);

/** What one can press beside the text, and the one that somebody has chosen. */
const canIn = ({ ink, line, press }: Shades): Colors => ({
  ...{ fill: NONE, edge: NONE, ink: press.ink, pressed: press.pressed },
  on: { fill: pale(line), edge: NONE, ink },
});
function jobsOf(shades: Shades): Every<Look> {
  const { depths, line, names, ink, on, top } = shades;
  const [can, sign] = [canIn(shades), { fill: pale(line) }];
  const surface = { fill: depths[1] ?? NONE };
  /** The same, a little stronger. */
  const mine = { fill: depths[2] ?? NONE };
  /** While somebody holds down what has quiet words in it, too, one can still read them. */
  const held = { pressed: mine.fill };
  const loud = { fill: on.fill, edge: on.fill, ink: on.ink };
  const first = { ...loud, pressed: through(on.fill, 0xe8) };
  // Where an edge is all that says so
  const menu = { fill: top.fill, edge: top.edge, line: 1 };
  return {
    ...{ main: {}, bar: surface, side: surface, top: { fill: top.fill }, menu, card: surface },
    ...{ surface, danger: { ...surface, edge: ink, line: 1 }, mine, going: surface },
    ...{ code: surface, gray: mine, room: { fill: NONE } },
    ...{ first, second: sign, thing: { ...surface, ...held, edge: NONE }, can, button: can },
    ...{ open: { ...can, ...held }, still: {}, away: {}, me: { ...can, ...held } },
    way: { ...can, on: { fill: NONE, edge: NONE, ink } },
    ...{ looks: menu, look: { ...can, on: loud } },
    ...{ sign, face: sign, chip: surface, loud, logo: { fill: NONE } },
    // ── quickdraw-game:start ──
    ...{ gold: loud, silver: sign, bronze: sign, you: loud },
    // ── quickdraw-game:end ──
    ...inks({
      ...{
        name: ink,
        headline: ink,
        title: ink,
        named: ink,
        strong: ink,
        soft: names,
        over: names,
        wrong: ink,
      },
      ...{ onFirst: on.ink, pale: names, onMine: ink, onMineSoft: names },
      ...{ plain: ink, comment: names, string: ink, keyword: ink, number: ink, type: ink },
      call: ink,
    }),
  };
}

const colorsOf = ({ fill, edge, ink, pressed, off, on, wrong }: Look = {}): Colors => ({
  ...(fill !== undefined && { fill }),
  ...(edge !== undefined && { edge }),
  ...(ink !== undefined && { ink }),
  ...(pressed !== undefined && { pressed }),
  ...{ ...(off && { off }), ...(on && { on }), ...(wrong && { wrong }) },
});
/** The colors of each kind. How large it is, all looks say together. */
function kindsOf({ kinds }: Pick<Skin, "kinds">, shades: Shades) {
  const [button, field] = [colorsOf(kinds.button), colorsOf(kinds.field)];
  return {
    // What holds others only puts them in order, unless a page says that it's a surface
    ...{ row: { fill: NONE }, column: { fill: NONE }, title: { fill: NONE }, text: { fill: NONE } },
    ...{ button: { ...button, line: 1 }, field: { ...field, line: 1 } },
    ...{ link: canIn(shades), toggle: colorsOf(kinds.toggle) },
  };
}

export const bones =
  (ink: Ink): Puts =>
  (page) => {
    const { dark, ...light } = withoutNames(inked(ink));
    const [byDay, atNight] = [jobsOf(ink.day), jobsOf(ink.night)];
    const { many, ...sized } = boxesIn<Look>(page, { kinds: kindsOf(light, ink.day), jobs: byDay });
    return {
      ...{ ...light, words: LETTERS, ...sized, many: { ...light.many, ...many } },
      // The bar is a low row, too, and says itself how much room there is in it
      low: {},
      over: { ...light.over, ...OVER },
      ...(dark && {
        dark: {
          ...{ ...dark, kinds: kindsOf(dark, ink.night), over: { ...dark.over, fill: NONE } },
          boxes: jobsIn(page, atNight),
        },
      }),
    };
  };
/** In the ink that somebody has chosen. */
export function keptBones(): Loaded {
  const ink = keptInk();
  return { puts: bones(ink), around: groundsOf(ink) };
}
