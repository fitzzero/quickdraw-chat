// The boxes of the list of somebody's boards: how large they are, and what for. It wears the look of all
// pages. A board itself doesn't: it has its own ink (look.ts).
import { dialog, lookOf, only, small, wrongWords } from "../looks/look";
import Drawing from "./boards-drawing";

const [soft, first, can] = [{ job: "soft" }, { job: "first" }, { job: "can" }] as const;

export const look = lookOf(Drawing, undefined, {
  "Boards.Head": { pad: [0, 4] },
  "Boards.Head.New": first,
  // What scrolls cuts off the shadow of what is in it
  "Boards.List": { pad: [4, 10], gap: 10 },
  "Boards.List.Board": { pad: [2, 4], gap: 0, round: 14, job: "surface" },
  // What opens a board fills its row, up to the dots
  "Boards.List.Board.Open": { pad: 8, gap: 2, round: 10, job: "open" },
  "Boards.List.Board.Open.Name": { words: { weight: 600 }, job: "named" },
  "Boards.List.Board.Open.About": { words: small, job: "soft" },
  "Boards.List.Board.More": only,
  "Boards.List.Board.More.Dots": { words: { size: 20, weight: 700 } },
  "Boards.List.Nothing": soft,
  "Boards.List.Wait": soft,
  "Boards.List.Out": soft,
  "Boards.List.Sorry": soft,
  "Boards.Standard": can,
  "Boards.New board": { ...dialog, pad: 20 },
  "Boards.New board.Create": first,
  "Boards.New board.Wrong": wrongWords,
  "Boards.Goodbye": { ...dialog, pad: 20 },
  "Boards.Goodbye.Question": { job: "named" },
  "Boards.Goodbye.Forever": soft,
  "Boards.Goodbye.Others": soft,
  "Boards.Goodbye.Owner": soft,
  "Boards.Goodbye.Delete": first,
  "Boards.Goodbye.Keep": can,
  "Boards.Goodbye.Leave": first,
  "Boards.Goodbye.Stay": can,
  "Boards.Goodbye.Failed": wrongWords,
});
