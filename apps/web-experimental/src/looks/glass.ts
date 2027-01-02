// What "Quickdraw" and "Day" are made of: panes of glass, with light at their edges. What one can press on a
// page is a thing: it has a side, comes toward the mouse, leans a little, and goes in when somebody presses it.
// Each of the two has a file with the light in which that glass stands, and they differ in nothing else.
import {
  type BoxLook,
  type Color,
  type Dress,
  type Halo,
  type Inks,
  type Paint,
  type Run,
  type StandsOut,
  inks,
} from "./look";

const NONE = 0;
/** From the upper end of a pane to its lower one. */
type Two = readonly [from: Paint, to: Paint];
/** The colors of a box that is there all the time, or only in one state. */
interface Colors {
  readonly fill: Paint;
  readonly edge: Paint;
  readonly ink: Paint;
}

export interface Light extends Omit<Dress, "kinds" | "jobs" | "corners"> {
  /** It falls on the glass from the top left. There an edge has the first color, and the last one at the other end. */
  readonly rim: Run;
  readonly faint: Run;
  /** An edge below the hand, which catches all of it. */
  readonly lit: Run;
  /** Along the bar, the brightest in its middle. */
  readonly beam: Run;
  /** What shines out of whatever one can press, and out of what matters most. */
  readonly blue: Paint;
  readonly violet: Paint;
  /** So strong are light and shadow around a box, beside 1. */
  readonly glow: number;
  readonly shadow: number;
  /** The panes: what lies lowest comes first. */
  readonly side: Two;
  readonly bar: Two;
  readonly surface: Two;
  readonly button: Two;
  readonly top: Two;
  /** A button while somebody holds it down, and one that nobody can press. */
  readonly held: Two;
  readonly off: Colors;
  /** What lies in the page, such as a field, and the edge of that. */
  readonly deep: Paint;
  readonly deepEdge: Paint;
  /** What is quiet, and what of it shows below the hand, and while somebody holds it down. */
  readonly quiet: Paint;
  readonly hover: Paint;
  readonly press: Paint;
  /** The page that somebody is on, in the menu. */
  readonly here: Omit<BoxLook, "glow">;
  /** The look that somebody has chosen, and all that is as strong as that. */
  readonly chosen: Two;
  readonly chosenEdge: Two;
  readonly sign: Colors;
  /** My name, and what I have written. */
  readonly me: Two;
  readonly mine: Two;
  readonly mineEdge: Two;
  readonly going: Two;
  readonly goingEdge: Two;
  readonly code: Omit<Colors, "ink">;
  readonly gray: Paint;
  readonly danger: Paint;
  readonly inks: Inks<Paint>;
}

/** So much of its side a button shows, so far it comes toward the mouse, and so far it goes in. */
const [SIDE, UP, DOWN] = [{ thick: 5 }, { rises: 4, leans: 3 }, { rises: -3 }] as const;
/** What stands in the bar or in the menu stays flat. When everything rises, nothing does. */
const STILL = { rises: 0, leans: 0 } as const;
const run = ([from, to]: Two): Run => ({ from, to });
// ── quickdraw-game:start ──
/** One of the first three places. It shines in each light. */
const medal = (from: Color, to: Color, light: Color): BoxLook => ({
  ...{ fill: { from, to, goes: "down right" }, ink: 0x14162aff, light },
  ...{ glow: { soft: 16, strong: 0.65 }, line: 1, edge: 0xffffff80 },
});
// ── quickdraw-game:end ──

/** The pieces out of which all is made. */
function piecesIn(light: Light) {
  const { rim, faint, blue, violet, hover, press, inks: inkOf } = light;
  const around = (soft: number, strong: number, far = 0): Halo => ({
    ...{ far, soft, strong: strong * light.glow },
  });
  const below = (far: number, soft: number, strong: number): Halo => ({
    ...{ far, soft, strong: strong * light.shadow },
  });
  /** As quiet as a link: it only shows itself below the hand. */
  const quiet: BoxLook = {
    ...{
      line: 1,
      fill: NONE,
      edge: NONE,
      ink: light.quiet,
      thick: 0,
      glow: "none",
      shadow: "none",
    },
    hover: { fill: hover, edge: NONE, ink: inkOf.strong, glow: "none", ...STILL },
    press: { fill: press, edge: NONE, ink: inkOf.strong, glow: "none", ...STILL },
    on: light.here,
  };
  const top: BoxLook = {
    ...{ line: 1, fill: run(light.top), edge: rim, light: violet },
    ...{ shadow: below(24, 60, 0.7), glow: around(60, 0.28) },
  };
  const surface: BoxLook = {
    ...{ line: 1, fill: run(light.surface), edge: faint, shadow: below(3, 8, 0.3) },
  };
  const thing: StandsOut = {
    ...{ ...surface, light: blue, thick: 6, shadow: below(4, 10, 0.35) },
    hover: {
      ...{ fill: run(light.surface), edge: rim, ink: inkOf.strong },
      ...{ glow: around(20, 0.2), shadow: below(5, 12, 0.6), rises: 5, leans: 3 },
    },
    press: {
      ...{ fill: run(light.held), edge: rim, ink: inkOf.strong },
      ...{ glow: around(10, 0.5), ...DOWN },
    },
  };
  /** As strong as what somebody has chosen. */
  const strong: BoxLook = {
    ...{ line: 1, fill: run(light.chosen), edge: run(light.chosenEdge), light: violet },
    ink: inkOf.onFirst,
  };
  /** The first letter of a name, on a small light, until the face has come. */
  const face: BoxLook = {
    fill: { from: 0x8fdcffff, via: 0x7aa2f7ff, to: 0x7c4dffff, goes: "down right" },
    ...{ ink: 0x14162aff, light: violet, glow: around(10, 0.4) },
  };
  return { around, below, quiet, top, surface, thing, strong, face };
}
type Pieces = ReturnType<typeof piecesIn>;

function kindsIn(light: Light, { around, face }: Pieces): Dress["kinds"] {
  const { rim, lit, blue, violet, off, inks: inkOf } = light;
  return {
    title: { ink: inkOf.title },
    picture: { ...face, glow: around(18, 0.5) },
    box: { fill: light.gray },
    button: {
      ...{ line: 1, fill: run(light.button), edge: rim, light: blue, glow: around(14, 0.22) },
      ...SIDE,
      hover: { edge: lit, ink: inkOf.strong, glow: around(24, 0.55), ...UP },
      press: { fill: run(light.held), glow: around(10, 0.6), ...DOWN },
      off: { ...off, glow: "none" },
    },
    link: {
      ...{ line: 1, edge: NONE, ink: light.quiet, light: violet },
      hover: { fill: light.hover, ink: inkOf.strong },
      press: { fill: light.press, ink: inkOf.strong },
      on: { ...light.here, glow: around(18, 0.35) },
    },
    field: { line: 1, fill: light.deep, edge: light.deepEdge, hover: { edge: blue } },
    // The edge is the color of its knob, too
    toggle: { fill: light.deep, edge: light.quiet, on: { fill: violet, edge: 0xffffffff }, off },
  };
}

function jobsIn(light: Light, pieces: Pieces): Dress["jobs"] {
  const { rim, faint, lit, danger, inks: inkOf } = light;
  const { around, below, quiet, top, surface, thing, strong, face } = pieces;
  const pane: BoxLook = { line: 1, shadow: below(10, 28, 0.45) };
  const sign: BoxLook = { line: 1, ...light.sign };
  const red = { ink: inkOf.wrong, edge: danger };
  return {
    // Nothing but its edge. As large as the screen, a pane costs the graphics card a sixth of the whole picture
    main: { line: 1, fill: NONE, edge: faint },
    bar: { ...pane, fill: run(light.bar), edge: light.beam },
    side: { ...pane, fill: run(light.side), edge: rim },
    ...{ top, card: top, surface, danger: { ...surface, edge: danger } },
    // It lies close to its button, and one still has to read what stands on that
    menu: { ...top, shadow: below(6, 18, 0.35), glow: around(24, 0.16) },
    mine: { ...surface, fill: run(light.mine), edge: run(light.mineEdge) },
    going: { ...surface, fill: run(light.going), edge: run(light.goingEdge) },
    ...{ code: { line: 1, ...light.code }, gray: { fill: light.gray }, room: { fill: NONE } },
    first: {
      ...{ ...strong, ...SIDE, glow: around(22, 0.6) },
      hover: {
        ...{ fill: run(light.chosen), edge: { from: 0xffffffff, to: 0xb79dffff } },
        ...{ ink: inkOf.onFirst, glow: around(34, 0.95, 1), ...UP },
      },
      press: {
        ...{ fill: { from: 0x5326d6ff, to: 0x6d40f5ff }, edge: run(light.chosenEdge) },
        ...{ ink: inkOf.onFirst, glow: around(14, 0.7), ...DOWN },
      },
    },
    ...{ second: thing, thing, can: quiet, open: quiet },
    still: { thick: 0, hover: STILL, press: STILL },
    // A button that holds others has no side by itself
    button: { line: 1, ...SIDE },
    away: {
      ...{ ...red, light: inkOf.wrong },
      ...{ hover: { ...red, fill: run(light.button) }, press: { ...red, fill: run(light.held) } },
    },
    me: {
      ...{ line: 1, fill: run(light.me), edge: faint, glow: "none", thick: 0 },
      hover: { edge: lit, glow: around(18, 0.35), ...STILL },
      press: { fill: light.press, ...STILL },
    },
    way: { ...quiet, on: { fill: NONE, edge: NONE, ink: inkOf.strong, glow: "none" } },
    looks: { ...top, glow: "none", shadow: below(5, 14, 0.5) },
    look: { ...quiet, light: light.violet, on: { ...strong, glow: around(16, 0.5) } },
    ...{ sign, face, chip: sign },
    // So close around it that nothing cuts it off
    loud: {
      ...{ ...top, edge: lit, ink: inkOf.strong },
      ...{ shadow: below(3, 8, 0.5), glow: around(8, 0.5) },
    },
    // One sees through it, so there's no light around its box
    logo: { fill: NONE, glow: "none" },
    // ── quickdraw-game:start ──
    gold: medal(0xffe9a8ff, 0xf5a623ff, 0xffc24dff),
    silver: medal(0xf2f6ffff, 0x9fb0d9ff, 0xb9c8f2ff),
    bronze: medal(0xffd0b0ff, 0xd9763dff, 0xff9a62ff),
    you: { ...strong, glow: around(12, 0.5) },
    // ── quickdraw-game:end ──
    ...inks(inkOf),
  };
}

/** The glass in this light. */
export function glassIn(light: Light): Dress {
  const {
    name,
    behind,
    paper,
    tree,
    // ── quickdraw-game:start ──
    snakes,
    // ── quickdraw-game:end ──
    atMouse = 0,
  } = light;
  const pieces = piecesIn(light);
  const [kinds, jobs] = [kindsIn(light, pieces), jobsIn(light, pieces)];
  return {
    name,
    behind,
    paper,
    tree,
    // ── quickdraw-game:start ──
    snakes,
    // ── quickdraw-game:end ──
    atMouse,
    kinds,
    jobs,
  };
}
