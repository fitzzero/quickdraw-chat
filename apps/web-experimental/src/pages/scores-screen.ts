// What High Scores shows for each state.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import type { HighScoreEntry } from "@project/shared";
import { letterOf, whyOf } from "../standard";
import type { Code, Stand } from "./addresses";
import type { Around } from "./frame";
import { onDesk, onPhone } from "./frame-screen";
import { type Runs, watchRuns } from "./scores";
import Drawing from "./scores-drawing";
import { look } from "./scores-look";

interface State {
  readonly around: Around;
  readonly runs: Runs;
}
/** A row doesn't hear where it stands in the list, so its item knows that. */
interface Ranked extends HighScoreEntry {
  readonly id: string;
  readonly rank: number;
}

const PLACES = ["first", "second", "third"] as const;
const Run = (
  { id, rank, name, isGuest, bestLength }: Ranked,
  me: string | undefined,
): Fill<typeof Drawing, "Run"> => ({
  is: [...(isGuest ? (["guest"] as const) : []), ...(id === me ? (["you"] as const) : [])],
  Place: PLACES[rank - 1] ?? "one of many",
  Rank: String(rank),
  Letter: letterOf(name ?? "?"),
  Name: name ?? "Anonymous",
  Length: String(bestLength),
});
const Gray = (_: number): Fill<typeof Drawing, "Gray row"> => ({});

/** What is the page's own, on a desk as on a phone. */
function best({ around, runs }: State, again: () => void) {
  const { data, error } = runs;
  const rows = data?.map((one, k): Ranked => ({ ...one, id: one.userId, rank: k + 1 }));
  const filled = rows?.length === 0 ? "empty" : "filled";
  // What is there stays there when a later question fails
  const hasFailed = error !== undefined && (rows ?? []).length === 0;
  return {
    Title: rows === undefined && around.isSlow ? "slow" : null,
    Best: hasFailed ? "failed" : "there",
    Runs: rows === undefined ? "loading" : filled,
    Run: each(rows, Run, typeof around.who === "string" ? undefined : around.who.id),
    "Gray row": each([1, 2, 3, 4, 5], Gray),
    Why: whyOf(error),
    "Try again": again,
  } as const;
}

function scoresScreen({ connection, frame }: Stand): Screen<State> {
  // Whoever comes back sees at once what was there
  let runs: Runs = {};
  let again = (): void => undefined;
  return {
    start: () => ({ around: frame.now, runs }),
    follow: (set) => {
      const stop = frame.follow((around) => {
        set(() => ({ around }));
      });
      const watching = watchRuns(connection, (answer) => {
        runs = answer;
        set(() => ({ runs }));
      });
      again = () => {
        watching.again();
      };
      return () => {
        stop();
        watching.end();
      };
    },
    show: (now) => {
      const { around } = now;
      const own = best(now, () => {
        again();
      });
      return around.isPhone
        ? fill(Drawing, "High Scores phone", { ...onPhone(around, frame), Main: own })
        : fill(Drawing, "High Scores", { ...onDesk(around, frame), ...own });
    },
  };
}

export const scores: Code = {
  look,
  open: (stand) => {
    const screen = scoresScreen(stand);
    return (show) => {
      show(screen);
    };
  },
};
