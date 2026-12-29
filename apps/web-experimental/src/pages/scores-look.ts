// The boxes of High Scores, beside the frame: how large they are, and what for.
import { inTheMiddle, lookOf, pageTitle, small } from "../looks/look";
import Drawing from "./scores-drawing";

const head = {
  words: { size: 12, weight: 600, line: 18, track: 0.8, caps: true },
  job: "over",
} as const;
/** A small sign behind a name. */
const chip = { pad: [2, 10], pill: 11, words: small } as const;
/** One of the first three places. */
const medal = { circle: 17, middle: true, words: { weight: 700 } } as const;
const soft = { job: "soft" } as const;

export const look = lookOf(Drawing, "High Scores", {
  "High Scores.Page.Main.Title.Cup": { words: { size: 28, line: 36 } },
  "High Scores.Page.Main.Title.High Scores": pageTitle,
  "High Scores.Page.Main.Best": { gap: 6 },
  "High Scores.Page.Main.Best.Heads": { pad: [2, 12] },
  "High Scores.Page.Main.Best.Heads.Number": { ...head, middle: true },
  "High Scores.Page.Main.Best.Heads.Player": head,
  "High Scores.Page.Main.Best.Heads.Longest.Best": head,
  "High Scores.Page.Main.Best.Runs": { gap: 6 },
  "High Scores.Page.Main.Best.Runs.Run": { round: 14, job: "surface" },
  "High Scores.Page.Main.Best.Runs.Run.Place.Rank": soft,
  "High Scores.Page.Main.Best.Runs.Run.Place.First": { ...medal, job: "gold" },
  "High Scores.Page.Main.Best.Runs.Run.Place.Second": { ...medal, job: "silver" },
  "High Scores.Page.Main.Best.Runs.Run.Place.Third": { ...medal, job: "bronze" },
  "High Scores.Page.Main.Best.Runs.Run.Face": { circle: 16, job: "sign" },
  "High Scores.Page.Main.Best.Runs.Run.Guest": { ...chip, job: "sign" },
  "High Scores.Page.Main.Best.Runs.Run.You": { ...chip, job: "you" },
  "High Scores.Page.Main.Best.Runs.Run.Longest.Length": { words: { weight: 600 }, job: "strong" },
  "High Scores.Page.Main.Best.Runs.Loading": { gap: 6 },
  "High Scores.Page.Main.Best.Runs.Loading.Gray row": { round: 14, job: "gray" },
  "High Scores.Page.Main.Best.Runs.Loading.Slow": { pad: [10, 0], words: small, job: "soft" },
  "High Scores.Page.Main.Best.Failed": { pad: [32, 0], gap: 12 },
  "High Scores.Page.Main.Best.Failed.Couldn't load the high scores": inTheMiddle,
  "High Scores.Page.Main.Best.Failed.Why": soft,
});
