// What High Scores looks like, beside the frame.
import { type PageLook, common } from "./look";

const { plain, small } = common;

export const look: PageLook = {
  sizes: {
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
  },
  colors: ({ surface, quiet, face }) => ({
    "High Scores.Page.Main.Title.Slow": quiet,
    "High Scores.Page.Main.Best.Heads.Number": quiet,
    "High Scores.Page.Main.Best.Heads.Player": quiet,
    "High Scores.Page.Main.Best.Heads.Longest.Best": quiet,
    "High Scores.Page.Main.Best.Runs.Run": surface,
    "High Scores.Page.Main.Best.Runs.Run.Rank": quiet,
    "High Scores.Page.Main.Best.Runs.Run.Face": face,
    "High Scores.Page.Main.Best.Runs.Run.Guest": quiet,
    "High Scores.Page.Main.Best.Runs.Gray row": surface,
  }),
};
