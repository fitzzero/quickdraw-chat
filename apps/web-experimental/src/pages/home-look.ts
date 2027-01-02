// The boxes of the home page, beside the frame: how large they are, and what for.
import { type Boxes, type PageLook, freeLookOf, inTheMiddle, only, small } from "../looks/look";
import Drawing from "./home-drawing";
import { HIGH } from "./windows";

/** Letters of code are all equally wide. */
const code = {
  font: 'ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace',
  size: 13,
  line: 20,
} as const;
/** The small words above a title. */
const over = {
  words: { size: 12, weight: 600, line: 18, track: 1, caps: true },
  job: "over",
} as const;
const heading = {
  pad: [4, 0],
  words: { size: 26, line: 34, track: -0.5 },
  job: "headline",
} as const;
const start = { pad: [12, 22], middle: true, words: { weight: 600 } } as const;
const shell = { pad: 20, round: 16, job: "code" } as const;
const [plain, prompt] = [
  { words: code, job: "plain" },
  { words: code, job: "keyword" },
] as const;
const soft = { job: "soft" } as const;
/**
 * What comes after the first screen. On a phone 390 wide, its first title is a bit wider than the room that this leaves: so it
 * has two lines in each look, and not only where a title has wider letters.
 */
const section = { pad: [32, 12], gap: 12 } as const;

/** It goes from one edge of the window to the other. */
const bar = { round: 0, job: "bar" } as const;
const way = { job: "way" } as const;
/** What doesn't fit beside the pages in one line. */
const tiny = { words: { size: 12, line: 16 }, ...soft } as const;

const BOXES: Boxes<typeof Drawing> = {
  Home: { pad: 0, gap: 0 },
  "Home phone": { pad: 0, gap: 0 },
  // ── quickdraw-game:start ──
  "Home.Above": { wide: 0, high: 0, round: 0, job: "logo" },
  // ── quickdraw-game:end ──
  "Home.Bar": { ...bar, pad: [6, 20], gap: 8 },
  "Home.Bar.Brand": { pad: [6, 12], gap: 10, round: 12, job: "way" },
  "Home.Bar.Brand.Logo": { job: "logo" },
  // The pages stand right beside it. In letters of its own, it would move them
  "Home.Bar.Brand.App": { words: { size: 17, weight: 600, line: 24 }, job: "named" },
  "Home.Bar.Menu": { pad: [0, 8], gap: 2 },
  "Home.Bar.Menu.Start": way,
  "Home.Bar.Menu.Chats": way,
  // ── quickdraw-game:start ──
  "Home.Bar.Menu.Play": way,
  "Home.Bar.Menu.Scores": way,
  // ── quickdraw-game:end ──
  "Home.Bar.Menu.Boards": way,
  "Home.Bar.User": { gap: 8 },
  "Home.Bar.User.Me": { pad: 4, circle: 22, job: "can" },
  "Home.Bar.User.Me.Face": { circle: 18, job: "face" },
  "Home.Bar.User.Sign In": { pad: [8, 16], words: { weight: 600 }, job: "me" },
  "Home.Bar.User.Gray me": { round: 12, job: "gray" },
  "Home.Bar.User.Slow": tiny,
  "Home.Bar.User.Old": tiny,
  "Home.Bar.User.Load again": { job: "still" },
  "Home.Bar.Standard": only,
  "Home.Bar.Code": way,
  "Home phone.Bar": { ...bar, pad: [6, 8], gap: 4 },
  // At both ends there's so much room that the bar and the looks lie on nothing there. Whoever goes through the page by
  // keyboard always has that much around the place where they are, too
  "Home.Main": { pad: [80, 24], gap: 16 },
  "Home phone.Main": { pad: [72, 12] },
  "Home.Main.First screen": { gap: 0 },
  "Home.Main.First screen.Around": { pad: 0, gap: 0 },
  "Home.Main.First screen.Around.Pitch": { pad: 0, gap: 12 },
  "Home.Main.First screen.Around.Pitch.Tree": { job: "logo" },
  "Home.Main.First screen.Around.Pitch.Small tree": { job: "logo" },
  "Home.Main.First screen.Around.Pitch.Large logo": { job: "logo" },
  "Home.Main.First screen.Around.Pitch.Name": {
    ...{ ...inTheMiddle, words: { size: 60, weight: 800, line: 68, track: -2 }, job: "name" },
  },
  "Home.Main.First screen.Around.Pitch.Tagline": {
    ...{ middle: true, words: { size: 20, weight: 600, line: 28 }, job: "strong" },
  },
  "Home.Main.First screen.Around.Pitch.Subtitle": {
    middle: true,
    words: { size: 16, line: 25 },
    ...soft,
  },
  "Home.Main.First screen.Around.Pitch.Ways": { pad: [8, 0] },
  // ── quickdraw-game:start ──
  "Home.Main.First screen.Around.Pitch.Ways.Play the demo": { ...start, job: "first" },
  // ── quickdraw-game:end ──
  "Home.Main.First screen.Around.Pitch.Ways.View on GitHub": { ...start, job: "second" },
  "Home.Main.First screen.Around.Pitch.Built with": { gap: 8 },
  "Home.Main.First screen.Around.Pitch.Built with.Parts": { pad: 0, gap: 8 },
  "Home.Main.First screen.Around.Pitch.Built with.Parts.Part": {
    ...{ pad: [5, 13], pill: 15, words: small, job: "chip" },
  },
  "Home.Main.What you get": section,
  "Home.Main.What you get.Over": over,
  "Home.Main.What you get.Promise": heading,
  "Home.Main.What you get.Shelf": { pad: [3, 0], gap: 12 },
  "Home.Main.What you get.Shelf.Place": { pad: 0 },
  "Home.Main.What you get.Shelf.Place.Feature": {
    ...{ pad: 20, gap: 8, round: 18, middle: false },
    ...{ words: { weight: 400 }, job: "thing" },
  },
  "Home.Main.What you get.Shelf.Place.Feature.Sign": { words: { size: 26, line: 36 } },
  "Home.Main.What you get.Shelf.Place.Feature.Feature title": {
    ...{ words: { size: 16, weight: 600 }, job: "named" },
  },
  "Home.Main.What you get.Shelf.Place.Feature.Short": {
    words: { size: 14, line: 21 },
    ...soft,
  },
  "Home.Main.What you get.Shelf.Place.Feature.View the code": { words: small, job: "over" },
  "Home.Main.Quick start": section,
  "Home.Main.Quick start.Over it": over,
  "Home.Main.Quick start.In four commands": heading,
  "Home.Main.Quick start.Terminal": shell,
  "Home.Main.Quick start.Terminal.All": { gap: 8 },
  "Home.Main.Quick start.Terminal.All.Command": { pad: 0 },
  "Home.Main.Quick start.Terminal.All.Command.Prompt": prompt,
  "Home.Main.Quick start.Terminal.All.Command.Types": plain,
  // ── quickdraw-template:start ──
  "Home.Main.Quick start.Terminal.All.Then": { words: code, job: "comment" },
  "Home.Main.Quick start.Terminal.All.Fork.Another prompt": prompt,
  "Home.Main.Quick start.Terminal.All.Fork.Fork command": plain,
  // ── quickdraw-template:end ──
  "Home.Main.Quick start.Links": { pad: [16, 0], gap: 8 },
  "Home.Main.Quick start.License": { words: small, ...soft },
  // It cuts off the shadow around them, so there's room for that
  "Home.Looks": { pad: [12, 24] },
  "Home.Looks.All": { pad: 5, gap: 2, pill: 27, job: "looks" },
  "Home.Looks.All.Each look": { pad: [8, 18], pill: 22, job: "look" },
  // So close to each other that a window 320 wide has room for all of them
  "Home phone.Looks": { pad: [0, 4] },
  "Home phone.Looks.Below them": { job: "room" },
  "Home phone.Looks.All": { pad: 4, gap: 0, pill: 26, job: "looks" },
  "Home phone.Looks.All.Each look": {
    ...{ pad: [8, 8], pill: 22, words: { size: 14, weight: 600 }, job: "look" },
  },
  "Home.One feature.Story": { pad: 24, gap: 16, round: 24, job: "top" },
  "Home.One feature.Story.Head.Its sign": { words: { size: 24, line: 32 } },
  "Home.One feature.Story.Its story": soft,
  "Home.One feature.Story.Code": shell,
  "Home.One feature.Story.Code.Lines": { gap: 0 },
  "Home.One feature.Story.Code.Lines.Line": { pad: 0, gap: 0 },
  "Home.One feature.Story.Code.Lines.Line.Piece": { pad: 0, gap: 0, circle: 0 },
  "Home.One feature.Story.Code.Lines.Line.Piece.Plain": plain,
  "Home.One feature.Story.Code.Lines.Line.Piece.Comment": { words: code, job: "comment" },
  "Home.One feature.Story.Code.Lines.Line.Piece.String": { words: code, job: "string" },
  "Home.One feature.Story.Code.Lines.Line.Piece.Keyword": {
    ...{ words: { ...code, weight: 600 }, job: "keyword" },
  },
  "Home.One feature.Story.Code.Lines.Line.Piece.Number": { words: code, job: "number" },
  "Home.One feature.Story.Code.Lines.Line.Piece.Type": { words: code, job: "type" },
  "Home.One feature.Story.Code.Lines.Line.Piece.Fn": { words: code, job: "call" },
  "Home.One feature.Story.Where it is": { words: { ...code, size: 12 }, ...soft },
  "Home.One feature.Story.Both.Close": { job: "can" },
  "Home.One feature.Story.Both.View source": {
    ...{ pad: [8, 16], words: { weight: 600 }, job: "first" },
  },
};

/** So much of the window the first screen takes at least, in pixels. Then what comes after it looks out below. */
const mostOf = (window: number): number => Math.max(480, Math.round(window * 0.76));
const lookWith = (high: number): PageLook =>
  freeLookOf(Drawing, {
    ...BOXES,
    "Home.Main.First screen.So high": { high, job: "room" },
  });
let last = { high: mostOf(HIGH), look: lookWith(mostOf(HIGH)) };
/** For a window that is so many pixels high. As long as that stays, it's the same object, so nobody puts it on twice. */
export function lookIn(window: number): PageLook {
  const high = mostOf(window);
  if (high !== last.high) last = { high, look: lookWith(high) };
  return last.look;
}
export const look = lookIn(HIGH);
