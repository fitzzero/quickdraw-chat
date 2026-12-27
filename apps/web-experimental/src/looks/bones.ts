// The look "Bones": the chosen ink without the names of the boxes, and with few lines. The sidebar and
// the bar are quiet surfaces, and what one can press only shows itself under the hand.
import {
  type Colors,
  type Ink,
  type Look,
  type Shades,
  type Skin,
  inked,
  withoutNames,
} from "@fitzzero/quickdraw-ui/skin";
import { FRAME, KINDS, MANY, OVER, type Own, type Puts, type Tones, pageOf } from "./look";
import type Frame from "../pages/frame-drawing";

const NONE = 0;
/** The same color, but one sees less than half of it. */
const pale = (color: number): number => ((color & 0xffffff00) | 0x60) >>> 0;

function tonesOf({ depths, line, names, press, on }: Shades): Tones {
  const sign = { fill: pale(line) };
  const here = { ...sign, edge: NONE, ink: on.fill };
  return {
    surface: { fill: depths[1] ?? NONE },
    quiet: { ink: names },
    sign,
    loud: { fill: on.fill, edge: NONE, ink: on.ink },
    can: { fill: NONE, edge: NONE, ink: press.ink, pressed: press.pressed, on: here },
  };
}

const frame: Own<typeof Frame>["bones"] = ({ surface, quiet, sign, loud, can }) => ({
  "Frame.Sidebar": surface,
  "Frame.Sidebar.Menu.Chats.Head.Fold": can,
  "Frame.Sidebar.User.Me": can,
  "Frame.Sidebar.User.Me.Face": sign,
  "Frame.Sidebar.User.Me.Called.Email": quiet,
  "Frame.Sidebar.User.Wait": quiet,
  "Frame.Sidebar.User.Slow": quiet,
  "Frame.Page.Bar": surface,
  "Frame.Page.Bar.Where.Here": can,
  "Frame.Page.Bar.Looks": sign,
  "Frame.Page.Bar.Looks.Look": { ...can, on: loud },
  "Frame phone.Bar": surface,
  "Frame phone.Bar.Open": can,
  "Frame phone.Bar.Where.Here": can,
  "Frame.User menu.About me.Sign Out": can,
  "Frame.Lost connection.Reconnecting": loud,
  "Frame.Toast.What happened": loud,
});
/** Where an edge is all that says so. */
const LINES: Readonly<Record<string, Look>> = {
  "Frame.User menu.About me": { line: 1 },
  "Frame.Page menu.Pages": { line: 1 },
};

type Looks<L> = Readonly<Record<string, L | undefined>>;
/** Several looks as one, box by box. */
function merged(...all: readonly Looks<Look>[]): Record<string, Look> {
  const names = new Set(all.flatMap((looks) => Object.keys(looks)));
  return Object.fromEntries(
    [...names].map((name) => [name, Object.assign({}, ...all.map((looks) => looks[name])) as Look]),
  );
}

export const bones =
  (ink: Ink): Puts =>
  ({ name, own }) => {
    const { dark, ...light } = withoutNames(inked(ink));
    const colorsBy = (shades: Shades): Looks<Colors> => {
      const tones = tonesOf(shades);
      return { ...frame(tones), ...own.bones(tones) };
    };
    // What holds others only puts them in order, unless a line here says that it's a surface
    const kindsBy = ({ kinds }: Pick<Skin, "kinds">, shades: Shades): Looks<Look> => ({
      ...kinds,
      ...{ row: { fill: NONE }, column: { fill: NONE } },
      link: { ...kinds.link, ...tonesOf(shades).can },
    });
    return {
      ...light,
      kinds: merged(kindsBy(light, ink.day), KINDS),
      many: { ...light.many, ...MANY },
      over: { ...light.over, ...OVER },
      boxes: merged(FRAME, pageOf(name), own.sizes, LINES, colorsBy(ink.day)),
      ...(dark && {
        dark: {
          ...dark,
          kinds: kindsBy(dark, ink.night),
          over: { ...dark.over, fill: NONE },
          boxes: colorsBy(ink.night) as Record<string, Colors>,
        },
      }),
    };
  };
