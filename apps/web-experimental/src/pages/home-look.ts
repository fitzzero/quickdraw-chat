// What the home page looks like, beside the frame.
import type { BoxLook } from "@fitzzero/quickdraw-ui/flesh";
import { lookOf, small } from "../looks/look";
import Drawing from "./home-drawing";

/** Letters of code are all equally wide. */
const code = {
  font: 'ui-monospace, "SF Mono", "Cascadia Code", Menlo, Consolas, monospace',
  size: 13,
  line: 20,
} as const;
/** The small words above a title. */
const over = { words: { size: 12, weight: 600, line: 18, track: 1, caps: true } } as const;
const heading = { pad: [4, 0], words: { size: 26, line: 34, track: -0.5 } } as const;
const way = { pad: [12, 22], middle: true, words: { weight: 600 } } as const;
const shell = { pad: 20, round: 16 } as const;

const ink = (color: number): BoxLook => ({ ink: color });
/** Dark enough for code, and the page still shines through a little. */
const dark: BoxLook = { line: 1, fill: 0x0c0d17d9, edge: 0x7aa2f738 };
const violet = ink(0xc3a6ffff);

export const look = lookOf(Drawing, "Home", {
  sizes: {
    "Home.Page.Main.Top": { pad: [40, 0] },
    "Home.Page.Main.Top.Pitch": { pad: [24, 0], gap: 18, round: 220 },
    "Home.Page.Main.Top.Pitch.Name": { words: { size: 60, weight: 800, line: 68, track: -2 } },
    "Home.Page.Main.Top.Pitch.Tagline": {
      middle: true,
      words: { size: 20, weight: 600, line: 28 },
    },
    "Home.Page.Main.Top.Pitch.Subtitle": { middle: true, words: { size: 16, line: 25 } },
    "Home.Page.Main.Top.Pitch.Ways": { pad: [8, 0] },
    // ── quickdraw-game:start ──
    "Home.Page.Main.Top.Pitch.Ways.Play the demo": way,
    // ── quickdraw-game:end ──
    "Home.Page.Main.Top.Pitch.Ways.View on GitHub": way,
    "Home.Page.Main.Top.Pitch.Built with": { gap: 8 },
    "Home.Page.Main.Top.Pitch.Built with.Parts": { pad: 0, gap: 8 },
    "Home.Page.Main.Top.Pitch.Built with.Parts.Part": { pad: [5, 13], round: 15, words: small },
    "Home.Page.Main.What you get": { pad: [32, 0], gap: 12 },
    "Home.Page.Main.What you get.Over": over,
    "Home.Page.Main.What you get.Promise": heading,
    "Home.Page.Main.What you get.Shelf": { pad: [3, 0], gap: 12 },
    "Home.Page.Main.What you get.Shelf.Place": { pad: 0 },
    "Home.Page.Main.What you get.Shelf.Place.Feature": {
      ...{ pad: 20, gap: 8, round: 18, middle: false },
      words: { weight: 400 },
    },
    "Home.Page.Main.What you get.Shelf.Place.Feature.Sign": { words: { size: 26, line: 36 } },
    "Home.Page.Main.What you get.Shelf.Place.Feature.Feature title": {
      words: { size: 16, weight: 600 },
    },
    "Home.Page.Main.What you get.Shelf.Place.Feature.Short": { words: { size: 14, line: 21 } },
    "Home.Page.Main.What you get.Shelf.Place.Feature.View the code": { words: small },
    "Home.Page.Main.Quick start": { pad: [32, 0], gap: 12 },
    "Home.Page.Main.Quick start.Over it": over,
    "Home.Page.Main.Quick start.In four commands": heading,
    "Home.Page.Main.Quick start.Terminal": shell,
    "Home.Page.Main.Quick start.Terminal.All": { gap: 8 },
    "Home.Page.Main.Quick start.Terminal.All.Command": { pad: 0 },
    "Home.Page.Main.Quick start.Terminal.All.Command.Prompt": { words: code },
    "Home.Page.Main.Quick start.Terminal.All.Command.Types": { words: code },
    // ── quickdraw-template:start ──
    "Home.Page.Main.Quick start.Terminal.All.Then": { words: code },
    "Home.Page.Main.Quick start.Terminal.All.Fork.Another prompt": { words: code },
    "Home.Page.Main.Quick start.Terminal.All.Fork.Fork command": { words: code },
    // ── quickdraw-template:end ──
    "Home.Page.Main.Quick start.Links": { pad: [16, 0], gap: 8 },
    "Home.Page.Main.Quick start.License": { words: small },
    "Home.One feature.Story": { pad: 24, gap: 16, round: 24 },
    "Home.One feature.Story.Head.Its sign": { words: { size: 24, line: 32 } },
    "Home.One feature.Story.Code": shell,
    "Home.One feature.Story.Code.Lines": { gap: 0 },
    "Home.One feature.Story.Code.Lines.Line": { pad: 0, gap: 0 },
    "Home.One feature.Story.Code.Lines.Line.Piece": { pad: 0, gap: 0, round: 0 },
    "Home.One feature.Story.Code.Lines.Line.Piece.Plain": { words: code },
    "Home.One feature.Story.Code.Lines.Line.Piece.Comment": { words: code },
    "Home.One feature.Story.Code.Lines.Line.Piece.String": { words: code },
    "Home.One feature.Story.Code.Lines.Line.Piece.Keyword": { words: { ...code, weight: 600 } },
    "Home.One feature.Story.Code.Lines.Line.Piece.Number": { words: code },
    "Home.One feature.Story.Code.Lines.Line.Piece.Type": { words: code },
    "Home.One feature.Story.Code.Lines.Line.Piece.Fn": { words: code },
    "Home.One feature.Story.Where it is": { words: { ...code, size: 12 } },
    "Home.One feature.Story.Both.View source": { pad: [8, 16], words: { weight: 600 } },
  },
  bones: ({ surface, quiet, sign, top, loud, can }) => ({
    // One sees through it, also before its script has come
    "Home.Page.Main.Top.Pitch.Large logo": { fill: 0 },
    "Home.Page.Main.Top.Pitch.Subtitle": quiet,
    // ── quickdraw-game:start ──
    "Home.Page.Main.Top.Pitch.Ways.Play the demo": loud,
    // ── quickdraw-game:end ──
    "Home.Page.Main.Top.Pitch.Ways.View on GitHub": sign,
    "Home.Page.Main.Top.Pitch.Built with.Parts.Part": surface,
    "Home.Page.Main.What you get.Over": quiet,
    "Home.Page.Main.What you get.Shelf.Place.Feature": { ...surface, edge: 0 },
    "Home.Page.Main.What you get.Shelf.Place.Feature.Short": quiet,
    "Home.Page.Main.What you get.Shelf.Place.Feature.View the code": quiet,
    "Home.Page.Main.Quick start.Over it": quiet,
    "Home.Page.Main.Quick start.Terminal": surface,
    "Home.Page.Main.Quick start.Terminal.All.Command.Prompt": quiet,
    // ── quickdraw-template:start ──
    "Home.Page.Main.Quick start.Terminal.All.Then": quiet,
    "Home.Page.Main.Quick start.Terminal.All.Fork.Another prompt": quiet,
    // ── quickdraw-template:end ──
    "Home.Page.Main.Quick start.License": quiet,
    "Home.One feature.Story": top,
    "Home.One feature.Story.Its story": quiet,
    "Home.One feature.Story.Code": surface,
    "Home.One feature.Story.Code.Lines.Line.Piece.Comment": quiet,
    "Home.One feature.Story.Where it is": quiet,
    "Home.One feature.Story.Both.Close": can,
    "Home.One feature.Story.Both.View source": loud,
  }),
  glass: ({ thing, top, soft, sign, first }) => ({
    // One light: at its edge, a glow begins with half its strength
    "Home.Page.Main.Top.Pitch": {
      ...{ fill: 0x7c4dff29, light: 0x7c4dffff },
      glow: { soft: 300, strong: 0.4 },
    },
    "Home.Page.Main.Top.Pitch.Large logo": { fill: 0, glow: "none" as const },
    "Home.Page.Main.Top.Pitch.Name": ink(0xd9deffff),
    "Home.Page.Main.Top.Pitch.Tagline": ink(0xf3f5ffff),
    "Home.Page.Main.Top.Pitch.Subtitle": ink(0xb4bde2ff),
    // ── quickdraw-game:start ──
    "Home.Page.Main.Top.Pitch.Ways.Play the demo": first,
    // ── quickdraw-game:end ──
    "Home.Page.Main.Top.Pitch.Ways.View on GitHub": { ...thing, ink: 0xe4e9fdff },
    "Home.Page.Main.Top.Pitch.Built with.Parts.Part": sign,
    "Home.Page.Main.What you get.Over": violet,
    "Home.Page.Main.What you get.Shelf.Place.Feature": thing,
    "Home.Page.Main.What you get.Shelf.Place.Feature.Feature title": ink(0xf3f5ffff),
    "Home.Page.Main.What you get.Shelf.Place.Feature.Short": soft,
    "Home.Page.Main.What you get.Shelf.Place.Feature.View the code": violet,
    "Home.Page.Main.Quick start.Over it": violet,
    "Home.Page.Main.Quick start.Terminal": dark,
    "Home.Page.Main.Quick start.Terminal.All.Command.Prompt": violet,
    // ── quickdraw-template:start ──
    "Home.Page.Main.Quick start.Terminal.All.Then": soft,
    "Home.Page.Main.Quick start.Terminal.All.Fork.Another prompt": violet,
    // ── quickdraw-template:end ──
    "Home.Page.Main.Quick start.License": soft,
    "Home.One feature.Story": top,
    "Home.One feature.Story.Its story": soft,
    "Home.One feature.Story.Code": dark,
    "Home.One feature.Story.Code.Lines.Line.Piece.Comment": ink(0x8a94c4ff),
    "Home.One feature.Story.Code.Lines.Line.Piece.String": ink(0x9ece6aff),
    "Home.One feature.Story.Code.Lines.Line.Piece.Keyword": ink(0xbb9af7ff),
    "Home.One feature.Story.Code.Lines.Line.Piece.Number": ink(0xff9e64ff),
    "Home.One feature.Story.Code.Lines.Line.Piece.Type": ink(0x7dcfffff),
    "Home.One feature.Story.Code.Lines.Line.Piece.Fn": ink(0x7aa2f7ff),
    "Home.One feature.Story.Where it is": soft,
    "Home.One feature.Story.Both.View source": first,
  }),
});
