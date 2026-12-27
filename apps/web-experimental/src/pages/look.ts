// The chosen ink without the names of the boxes, and with few lines: the sidebar and the bar are one
// quiet surface around the page. All of these are sizes, and colors that the ink has already.
import {
  type Colors,
  type Ink,
  type Look,
  type Shades,
  type Skin,
  inked,
  withoutNames,
} from "@fitzzero/quickdraw-ui/skin";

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
  "Frame.Page menu.Pages.Other": entry,
  "Frame.Lost connection": floating,
  "Frame.Lost connection.Reconnecting": pill,
  "Frame.Toast": floating,
  "Frame.Toast.What happened": pill,
};
const SCORES: Readonly<Record<string, Look>> = {
  "High Scores.Page": plain,
  "High Scores.Page.Main": { ...plain, pad: [24, 24], gap: 16 },
  "High Scores phone.Main": { pad: [16, 12] },
  "High Scores.Page.Main.Title": { ...plain, gap: 12 },
  "High Scores.Page.Main.Title.Cup": { words: { size: 24, line: 32 } },
  "High Scores.Page.Main.Title.High Scores": { words: { size: 24, line: 32 } },
  "High Scores.Page.Main.Title.Slow": { words: small },
  "High Scores.Page.Main.Best": { ...plain, gap: 4 },
  "High Scores.Page.Main.Best.Heads": { ...plain, pad: [4, 12], gap: 10 },
  "High Scores.Page.Main.Best.Heads.Number": { words: small },
  "High Scores.Page.Main.Best.Heads.Player": { words: small },
  "High Scores.Page.Main.Best.Heads.Longest": plain,
  "High Scores.Page.Main.Best.Heads.Longest.Best": { words: small },
  "High Scores.Page.Main.Best.Runs": { ...plain, gap: 4 },
  "High Scores.Page.Main.Best.Runs.Run": { pad: [6, 12], gap: 10, line: 0, round: 10 },
  "High Scores.Page.Main.Best.Runs.Run.Face": { ...plain, round: 16 },
  "High Scores.Page.Main.Best.Runs.Run.Face.Letter": { words: { weight: 600, size: 14 } },
  "High Scores.Page.Main.Best.Runs.Run.Guest": { words: small },
  "High Scores.Page.Main.Best.Runs.Run.You": { words: { ...small, weight: 600 } },
  "High Scores.Page.Main.Best.Runs.Run.Longest": plain,
  "High Scores.Page.Main.Best.Runs.Run.Longest.Length": { words: { weight: 600 } },
  "High Scores.Page.Main.Best.Runs.Gray row": { line: 0, round: 10 },
};
const NOWHERE: Readonly<Record<string, Look>> = {
  "Not Found.Page": plain,
  "Not Found.Page.Main": plain,
  "Not Found.Page.Main.Nothing": { ...plain, pad: 24, gap: 12 },
  "Not Found.Page.Main.Nothing.Magnifier": { words: { size: 44, line: 60 } },
  "Not Found.Page.Main.Nothing.Not Found": { words: { size: 22, line: 30 } },
  "Not Found.Page.Main.Nothing.Go Home": { pad: [10, 18], round: 10, words: { weight: 600 } },
  "Not Found.Page.Main.Nothing.There": { pad: [10, 18], round: 10, words: { weight: 600 } },
};

/** The same color, but one sees less than half of it. */
const pale = (color: number): number => ((color & 0xffffff00) | 0x60) >>> 0;

/** The colors of single boxes, out of an ink by day or at night. */
function colorsOf({ depths, line, names, press, on }: Shades): Readonly<Record<string, Colors>> {
  const surface = { fill: depths[1] ?? NONE };
  const quiet = { ink: names };
  const face = { fill: pale(line) };
  const here = { ...face, edge: NONE, ink: on.fill };
  const can = { fill: NONE, edge: NONE, ink: press.ink, pressed: press.pressed, on: here };
  const loud = { fill: on.fill, ink: on.ink };
  const entries = Object.keys(FRAME).filter((name) => FRAME[name] === entry);
  return {
    ...Object.fromEntries(entries.map((name) => [name, can])),
    "Frame.Sidebar": surface,
    "Frame.Page.Bar": surface,
    "Frame phone.Bar": surface,
    "Frame.Sidebar.User.Me.Face": face,
    "Frame.Sidebar.User.Me.Called.Email": quiet,
    "Frame.Sidebar.User.Connecting": quiet,
    "Frame.Lost connection.Reconnecting": loud,
    "Frame.Toast.What happened": loud,
    "High Scores.Page.Main.Title.Slow": quiet,
    "High Scores.Page.Main.Best.Heads.Number": quiet,
    "High Scores.Page.Main.Best.Heads.Player": quiet,
    "High Scores.Page.Main.Best.Heads.Longest.Best": quiet,
    "High Scores.Page.Main.Best.Runs.Run": surface,
    "High Scores.Page.Main.Best.Runs.Run.Rank": quiet,
    "High Scores.Page.Main.Best.Runs.Run.Face": face,
    "High Scores.Page.Main.Best.Runs.Run.Guest": quiet,
    "High Scores.Page.Main.Best.Runs.Gray row": surface,
  };
}

export function pagesLook(ink: Ink): Skin {
  const { dark, ...light } = withoutNames(inked(ink));
  const sizes: Readonly<Record<string, Look>> = { ...FRAME, ...SCORES, ...NOWHERE };
  const day = colorsOf(ink.day);
  const names = new Set([...Object.keys(sizes), ...Object.keys(day)]);
  return {
    ...light,
    kinds: { ...light.kinds, screen: { ...light.kinds.screen, pad: 0, gap: 0 } },
    boxes: Object.fromEntries([...names].map((name) => [name, { ...sizes[name], ...day[name] }])),
    ...(dark && { dark: { ...dark, boxes: colorsOf(ink.night) } }),
  };
}
