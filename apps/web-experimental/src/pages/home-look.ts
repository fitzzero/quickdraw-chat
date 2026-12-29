// The boxes of the home page, beside the frame: how large they are, and what for.
import { inTheMiddle, lookOf, small } from "../looks/look";
import Drawing from "./home-drawing";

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
const way = { pad: [12, 22], middle: true, words: { weight: 600 } } as const;
const shell = { pad: 20, round: 16, job: "code" } as const;
const [plain, prompt] = [
  { words: code, job: "plain" },
  { words: code, job: "keyword" },
] as const;
const soft = { job: "soft" } as const;

export const look = lookOf(Drawing, "Home", {
  "Home.Page.Main.Top": { pad: [40, 0] },
  "Home.Page.Main.Top.Pitch": { pad: [24, 0], gap: 18, circle: 220, job: "light" },
  "Home.Page.Main.Top.Pitch.Large logo": { job: "logo" },
  "Home.Page.Main.Top.Pitch.Name": {
    ...{ ...inTheMiddle, words: { size: 60, weight: 800, line: 68, track: -2 }, job: "name" },
  },
  "Home.Page.Main.Top.Pitch.Tagline": {
    ...{ middle: true, words: { size: 20, weight: 600, line: 28 }, job: "strong" },
  },
  "Home.Page.Main.Top.Pitch.Subtitle": { middle: true, words: { size: 16, line: 25 }, ...soft },
  "Home.Page.Main.Top.Pitch.Ways": { pad: [8, 0] },
  // ── quickdraw-game:start ──
  "Home.Page.Main.Top.Pitch.Ways.Play the demo": { ...way, job: "first" },
  // ── quickdraw-game:end ──
  "Home.Page.Main.Top.Pitch.Ways.View on GitHub": { ...way, job: "second" },
  "Home.Page.Main.Top.Pitch.Built with": { gap: 8 },
  "Home.Page.Main.Top.Pitch.Built with.Parts": { pad: 0, gap: 8 },
  "Home.Page.Main.Top.Pitch.Built with.Parts.Part": {
    ...{ pad: [5, 13], pill: 15, words: small, job: "chip" },
  },
  "Home.Page.Main.What you get": { pad: [32, 0], gap: 12 },
  "Home.Page.Main.What you get.Over": over,
  "Home.Page.Main.What you get.Promise": heading,
  "Home.Page.Main.What you get.Shelf": { pad: [3, 0], gap: 12 },
  "Home.Page.Main.What you get.Shelf.Place": { pad: 0 },
  "Home.Page.Main.What you get.Shelf.Place.Feature": {
    ...{ pad: 20, gap: 8, round: 18, middle: false },
    ...{ words: { weight: 400 }, job: "thing" },
  },
  "Home.Page.Main.What you get.Shelf.Place.Feature.Sign": { words: { size: 26, line: 36 } },
  "Home.Page.Main.What you get.Shelf.Place.Feature.Feature title": {
    ...{ words: { size: 16, weight: 600 }, job: "named" },
  },
  "Home.Page.Main.What you get.Shelf.Place.Feature.Short": {
    words: { size: 14, line: 21 },
    ...soft,
  },
  "Home.Page.Main.What you get.Shelf.Place.Feature.View the code": { words: small, job: "over" },
  "Home.Page.Main.Quick start": { pad: [32, 0], gap: 12 },
  "Home.Page.Main.Quick start.Over it": over,
  "Home.Page.Main.Quick start.In four commands": heading,
  "Home.Page.Main.Quick start.Terminal": shell,
  "Home.Page.Main.Quick start.Terminal.All": { gap: 8 },
  "Home.Page.Main.Quick start.Terminal.All.Command": { pad: 0 },
  "Home.Page.Main.Quick start.Terminal.All.Command.Prompt": prompt,
  "Home.Page.Main.Quick start.Terminal.All.Command.Types": plain,
  // ── quickdraw-template:start ──
  "Home.Page.Main.Quick start.Terminal.All.Then": { words: code, job: "comment" },
  "Home.Page.Main.Quick start.Terminal.All.Fork.Another prompt": prompt,
  "Home.Page.Main.Quick start.Terminal.All.Fork.Fork command": plain,
  // ── quickdraw-template:end ──
  "Home.Page.Main.Quick start.Links": { pad: [16, 0], gap: 8 },
  "Home.Page.Main.Quick start.License": { words: small, ...soft },
  "Home.Page.Main.Below the looks": { job: "room" },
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
});
