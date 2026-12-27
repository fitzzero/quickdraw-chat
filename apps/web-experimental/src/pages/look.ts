// What the frame looks like: the chosen ink without the names of the boxes, and with few lines. The
// sidebar and the bar are one quiet surface around the page. Each page adds what is its own, in a
// file beside this one. All of that is sizes, and colors that the ink has already.
import {
  type Colors,
  type Ink,
  type Look,
  type Shades,
  type Skin,
  inked,
  withoutNames,
} from "@fitzzero/quickdraw-ui/skin";

/** The few colors of a page, out of an ink by day or at night. */
interface Tones {
  /** What stands out from the ground. */
  readonly surface: Colors;
  readonly quiet: Colors;
  /** The circle with the first letter of a name. */
  readonly face: Colors;
  /** What somebody has to hear right now. */
  readonly loud: Colors;
  /** A line in a menu, and the one where somebody is. */
  readonly can: Colors;
}
/** What a page says about its boxes, by their addresses. */
export interface PageLook {
  readonly sizes: Readonly<Record<string, Look>>;
  readonly colors: (tones: Tones) => Readonly<Record<string, Colors>>;
}

const NONE = 0;
/** It only puts others in order. */
const plain: Look = { pad: 0, gap: 0, line: 0, fill: NONE };
/** One line in a menu, as high as a finger needs. */
const entry: Look = {
  ...{ pad: [11, 12], line: 0, round: 8, fill: NONE, middle: false },
  words: { weight: 400 },
};
const sign: Look = { pad: 0, line: 0, round: 8, fill: NONE };
const small = { size: 13, line: 18 };
/** What comes and goes at the lower edge. */
const pill: Look = { pad: [10, 18], line: 0, round: 21 };
/** What opens over a page stands a little away from the edge. */
const floating: Look = { ...plain, pad: 12 };
const menu: Look = { pad: 8, gap: 2, line: 1, round: 14 };

/** What the pages use as well. */
export const common = { plain, small };

const FRAME: Readonly<Record<string, Look>> = {
  "Frame.Sidebar": { ...plain, round: 0 },
  "Frame.Sidebar.Head": { ...plain, pad: [0, 24], gap: 12 },
  "Frame.Sidebar.Head.App": { words: { size: 17, weight: 600, line: 24 } },
  "Frame.Sidebar.Menu": { ...plain, pad: [8, 12], gap: 2 },
  "Frame.Sidebar.Menu.Home": entry,
  "Frame.Sidebar.Menu.Chats": { ...plain, gap: 2 },
  "Frame.Sidebar.Menu.Chats.Head": plain,
  "Frame.Sidebar.Menu.Chats.Head.All chats": entry,
  "Frame.Sidebar.Menu.Chats.Head.Fold": sign,
  "Frame.Sidebar.Menu.Chats.Latest": { ...plain, pad: [0, 12], gap: 2 },
  "Frame.Sidebar.Menu.Chats.Latest.Chat": entry,
  "Frame.Sidebar.Menu.Chats.Latest.Failed": { ...plain, gap: 8 },
  "Frame.Sidebar.Menu.Play": entry,
  "Frame.Sidebar.Menu.Scores": entry,
  "Frame.Sidebar.User": { ...plain, pad: 12 },
  "Frame.Sidebar.User.Me": { ...entry, pad: [8, 12], gap: 12 },
  "Frame.Sidebar.User.Me.Face": { ...plain, round: 18 },
  "Frame.Sidebar.User.Me.Face.Letter": { words: { weight: 600 } },
  "Frame.Sidebar.User.Me.Called": plain,
  "Frame.Sidebar.User.Me.Called.Name": { words: { weight: 600, line: 20 } },
  "Frame.Sidebar.User.Me.Called.Email": { words: small },
  "Frame.Sidebar.User.Sign In": entry,
  "Frame.Page": plain,
  "Frame.Page.Bar": { ...plain, round: 0, pad: [0, 16], gap: 4 },
  "Frame.Page.Bar.Where": plain,
  "Frame.Page.Bar.Where.Here": { ...entry, gap: 8 },
  "Frame.Page.Bar.Where.Here.Title": { words: { weight: 600 } },
  "Frame.Page.Bar.Standard": sign,
  "Frame.Page.Bar.Code": entry,
  "Frame phone.Bar": { ...plain, round: 0, pad: [0, 8], gap: 4 },
  "Frame phone.Bar.Open": sign,
  "Frame phone.Bar.Where": plain,
  "Frame phone.Bar.Where.Here": { ...entry, gap: 8 },
  "Frame phone.Bar.Where.Here.Title": { words: { weight: 600 } },
  "Frame phone.Bar.Standard": sign,
  "Frame phone.Bar.Code": entry,
  "Frame.User menu": floating,
  "Frame.User menu.About me": menu,
  "Frame.User menu.About me.Admin": entry,
  "Frame.User menu.About me.Profile": entry,
  "Frame.User menu.About me.Account": entry,
  "Frame.User menu.About me.Sign Out": entry,
  "Frame.Page menu": floating,
  "Frame.Page menu.Pages": menu,
  "Frame.Page menu.Pages.Other page": entry,
  "Frame.Lost connection": floating,
  "Frame.Lost connection.Reconnecting": pill,
  "Frame.Toast": floating,
  "Frame.Toast.What happened": pill,
};

/** The same color, but one sees less than half of it. */
const pale = (color: number): number => ((color & 0xffffff00) | 0x60) >>> 0;

function tonesOf({ depths, line, names, press, on }: Shades): Tones {
  const face = { fill: pale(line) };
  const here = { ...face, edge: NONE, ink: on.fill };
  return {
    surface: { fill: depths[1] ?? NONE },
    quiet: { ink: names },
    face,
    loud: { fill: on.fill, ink: on.ink },
    can: { fill: NONE, edge: NONE, ink: press.ink, pressed: press.pressed, on: here },
  };
}

const ENTRIES = Object.keys(FRAME).filter((name) => FRAME[name] === entry);
const frameColors = ({ surface, quiet, face, loud, can }: Tones): Record<string, Colors> => ({
  ...Object.fromEntries(ENTRIES.map((name) => [name, can])),
  "Frame.Sidebar": surface,
  "Frame.Page.Bar": surface,
  "Frame phone.Bar": surface,
  "Frame.Sidebar.User.Me.Face": face,
  "Frame.Sidebar.User.Me.Called.Email": quiet,
  "Frame.Sidebar.User.Wait": quiet,
  "Frame.Sidebar.User.Slow": quiet,
  "Frame.Lost connection.Reconnecting": loud,
  "Frame.Toast.What happened": loud,
});

/** The skin for a page: the chosen ink, the frame, and what is its own. */
export function lookOf(ink: Ink, { sizes, colors }: PageLook): Skin {
  const { dark, ...light } = withoutNames(inked(ink));
  const all: Readonly<Record<string, Look>> = { ...FRAME, ...sizes };
  const colorsBy = (shades: Shades): Record<string, Colors> => {
    const tones = tonesOf(shades);
    return { ...frameColors(tones), ...colors(tones) };
  };
  const day = colorsBy(ink.day);
  const names = new Set([...Object.keys(all), ...Object.keys(day)]);
  return {
    ...light,
    kinds: { ...light.kinds, screen: { ...light.kinds.screen, pad: 0, gap: 0 } },
    boxes: Object.fromEntries([...names].map((name) => [name, { ...all[name], ...day[name] }])),
    ...(dark && { dark: { ...dark, boxes: colorsBy(ink.night) } }),
  };
}
