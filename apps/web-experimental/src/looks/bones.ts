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
import {
  KINDS,
  type Looks,
  MANY,
  OVER,
  type Own,
  type Puts,
  type Tones,
  aroundOf,
  merged,
} from "./look";
import type Frame from "../pages/frame-drawing";

const NONE = 0;
/** The same color, but one sees less than half of it. */
const pale = (color: number): number => ((color & 0xffffff00) | 0x60) >>> 0;

function tonesOf({ depths, line, names, ink, press, on, top }: Shades): Tones {
  const sign = { fill: pale(line) };
  const here = { ...sign, edge: NONE, ink };
  return {
    surface: { fill: depths[1] ?? NONE },
    mine: { fill: depths[2] ?? NONE },
    top: { fill: top.fill },
    quiet: { ink: names },
    sign,
    loud: { fill: on.fill, edge: on.fill, ink: on.ink },
    wrong: { ink },
    can: { fill: NONE, edge: NONE, ink: press.ink, pressed: press.pressed, on: here },
  };
}

const frame: Own<typeof Frame>["bones"] = ({ surface, mine, top, quiet, sign, loud, can }) => ({
  "Frame.Sidebar": surface,
  // One sees through the logo, so nothing stands in its place until it has come
  "Frame.Sidebar.Head.Logo": { fill: NONE },
  "Frame.Sidebar.Menu.Chats.Head.Fold": can,
  // On a surface, what is gray has to be a little stronger
  "Frame.Sidebar.Menu.Chats.Latest.Gray chat.Gray line": mine,
  "Frame.Sidebar.User.Gray me": mine,
  "Frame.Sidebar.User.Me": can,
  "Frame.Sidebar.User.Me.Face": sign,
  "Frame.Sidebar.User.Me.Called.Email": quiet,
  "Frame.Sidebar.User.Slow": quiet,
  "Frame.Sidebar.User.Old": quiet,
  "Frame.Page.Header": surface,
  "Frame.Page.Header.Where.Here": can,
  "Frame.Page.Header.Where.Gray name": mine,
  "Frame.Page.Header.Standard": can,
  "Frame.Page.Header.Details": can,
  "Frame.Page.Header.Looks": sign,
  "Frame.Page.Header.Looks.Look": { ...can, on: loud },
  "Frame phone.Header": surface,
  "Frame phone.Header.Logo": { fill: NONE },
  "Frame phone.Header.Open": can,
  "Frame phone.Header.Where.Here": can,
  "Frame phone.Header.Where.Gray name": mine,
  "Frame phone.Header.Standard": can,
  "Frame phone.Header.Details": can,
  "Frame.User menu": top,
  "Frame.User menu.Sign Out": can,
  "Frame.Page menu": top,
  "Frame.Lost connection.Reconnecting": loud,
  "Frame.Toast.What happened": loud,
});
/** Where an edge is all that says so. */
const LINES: Readonly<Record<string, Look>> = {
  "Frame.User menu": { line: 1 },
  "Frame.Page menu": { line: 1 },
};

export const bones =
  (ink: Ink): Puts =>
  ({ name, main, own }) => {
    const { dark, ...light } = withoutNames(inked(ink));
    const colorsBy = (shades: Shades): Looks<Colors> => {
      const tones = tonesOf(shades);
      return { ...(name !== undefined && frame(tones)), ...own.bones(tones) };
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
      // The bar is a low row, too, and says itself how much room there is in it
      low: {},
      over: { ...light.over, ...OVER },
      boxes: merged<Look>(aroundOf({ name, main }), own.sizes, LINES, colorsBy(ink.day)),
      ...(dark && {
        dark: {
          ...dark,
          kinds: merged(kindsBy(dark, ink.night)),
          over: { ...dark.over, fill: NONE },
          boxes: merged(colorsBy(ink.night)),
        },
      }),
    };
  };
