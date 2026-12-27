// What High Scores looks like, beside the frame.
import type { BoxLook } from "@fitzzero/quickdraw-ui/flesh";
import { lookOf, small } from "../looks/look";
import Drawing from "./scores-drawing";

const head = { words: { size: 12, weight: 600, line: 18, track: 0.8, caps: true } } as const;
const violet = { ink: 0xc3a6ffff } as const;
/** A small sign behind a name. */
const chip = { pad: [2, 10], round: 11, words: small } as const;
/** One of the first three places. */
const medal = { round: 17, middle: true, words: { weight: 700 } } as const;
const shining = (from: number, to: number, light: number): BoxLook => ({
  ...{ fill: { from, to, goes: "down right" }, ink: 0x14162aff, light },
  ...{ glow: { soft: 16, strong: 0.65 }, line: 1, edge: 0xffffff80 },
});

export const look = lookOf(Drawing, "High Scores", {
  sizes: {
    "High Scores.Page.Main.Title.Cup": { words: { size: 28, line: 36 } },
    "High Scores.Page.Main.Title.High Scores": { words: { size: 28, line: 36, track: -0.6 } },
    "High Scores.Page.Main.Title.Slow": { words: small },
    "High Scores.Page.Main.Best": { gap: 6 },
    "High Scores.Page.Main.Best.Heads": { pad: [2, 12] },
    "High Scores.Page.Main.Best.Heads.Number": { ...head, middle: true },
    "High Scores.Page.Main.Best.Heads.Player": head,
    "High Scores.Page.Main.Best.Heads.Longest.Best": head,
    "High Scores.Page.Main.Best.Runs": { gap: 6 },
    "High Scores.Page.Main.Best.Runs.Run": { round: 14 },
    "High Scores.Page.Main.Best.Runs.Run.Place.First": medal,
    "High Scores.Page.Main.Best.Runs.Run.Place.Second": medal,
    "High Scores.Page.Main.Best.Runs.Run.Place.Third": medal,
    "High Scores.Page.Main.Best.Runs.Run.Face": { round: 16 },
    "High Scores.Page.Main.Best.Runs.Run.Face.Letter": { words: { weight: 600, size: 14 } },
    "High Scores.Page.Main.Best.Runs.Run.Guest": chip,
    "High Scores.Page.Main.Best.Runs.Run.You": chip,
    "High Scores.Page.Main.Best.Runs.Run.Longest.Length": { words: { weight: 600 } },
    "High Scores.Page.Main.Best.Runs.Gray row": { round: 14 },
  },
  bones: ({ surface, quiet, sign, loud }) => ({
    "High Scores.Page.Main.Title.Slow": quiet,
    "High Scores.Page.Main.Best.Heads.Number": quiet,
    "High Scores.Page.Main.Best.Heads.Player": quiet,
    "High Scores.Page.Main.Best.Heads.Longest.Best": quiet,
    "High Scores.Page.Main.Best.Runs.Run": surface,
    "High Scores.Page.Main.Best.Runs.Run.Place.Rank": quiet,
    "High Scores.Page.Main.Best.Runs.Run.Place.First": loud,
    "High Scores.Page.Main.Best.Runs.Run.Place.Second": sign,
    "High Scores.Page.Main.Best.Runs.Run.Place.Third": sign,
    "High Scores.Page.Main.Best.Runs.Run.Face": sign,
    "High Scores.Page.Main.Best.Runs.Run.Guest": sign,
    "High Scores.Page.Main.Best.Runs.Run.You": loud,
    "High Scores.Page.Main.Best.Runs.Gray row": surface,
  }),
  glass: {
    "High Scores.Page.Main.Title.High Scores": { ink: 0xf3f5ffff },
    "High Scores.Page.Main.Title.Slow": { ink: 0xa3adcfff },
    "High Scores.Page.Main.Best.Heads.Number": violet,
    "High Scores.Page.Main.Best.Heads.Player": violet,
    "High Scores.Page.Main.Best.Heads.Longest.Best": violet,
    "High Scores.Page.Main.Best.Runs.Run": {
      ...{ line: 1, fill: { from: 0x2a2e52e6, to: 0x1c1f39e6 } },
      edge: { from: 0x7dcfff52, via: 0x7aa2f726, to: 0x9d6bff52, goes: "down right" },
      shadow: { far: 3, soft: 8, strong: 0.3 },
    },
    "High Scores.Page.Main.Best.Runs.Run.Place.Rank": { ink: 0xa3adcfff },
    "High Scores.Page.Main.Best.Runs.Run.Place.First": shining(0xffe9a8ff, 0xf5a623ff, 0xffc24dff),
    "High Scores.Page.Main.Best.Runs.Run.Place.Second": shining(0xf2f6ffff, 0x9fb0d9ff, 0xb9c8f2ff),
    "High Scores.Page.Main.Best.Runs.Run.Place.Third": shining(0xffd0b0ff, 0xd9763dff, 0xff9a62ff),
    "High Scores.Page.Main.Best.Runs.Run.Face": {
      fill: { from: 0x3a4170ff, to: 0x2a2f55ff },
      line: 1,
      edge: 0x7aa2f766,
    },
    "High Scores.Page.Main.Best.Runs.Run.Guest": {
      ...{ line: 1, fill: 0x7aa2f71f, edge: 0x7aa2f766, ink: 0xc4d3ffff },
    },
    "High Scores.Page.Main.Best.Runs.Run.You": {
      ...{ line: 1, fill: { from: 0x7f52ffff, to: 0x5b2fe0ff }, edge: 0xd6c6ff99, ink: 0xffffffff },
      ...{ glow: { soft: 12, strong: 0.5 }, light: 0x7c4dffff },
    },
    "High Scores.Page.Main.Best.Runs.Run.Longest.Length": { ink: 0xf3f5ffff },
  },
});
