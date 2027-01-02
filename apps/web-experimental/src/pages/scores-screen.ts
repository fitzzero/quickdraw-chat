// What High Scores shows for each state.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { type Around, type Open, onDesk, onPhone, sorry } from "./frame-screen";
import { type OurPage, connection, frame } from "./pages";
import { type Ranked, type Runs, rankedIn, watchRuns } from "./scores";
import Drawing from "./scores-drawing";
import { look } from "./scores-look";
import { isPhone } from "./windows";

interface State extends Open {
  readonly runs: Runs;
}

const PLACES = ["first", "second", "third"] as const;
const Run = (
  { id, rank, name, image, isGuest, bestLength }: Ranked,
  me: string | undefined,
): Fill<typeof Drawing, "Run"> => ({
  is: [...(isGuest ? (["guest"] as const) : []), ...(id === me ? (["you"] as const) : [])],
  Place: PLACES[rank - 1] ?? "one of many",
  Rank: String(rank),
  Face: { src: image, letter: name ?? "?" },
  Name: name ?? "Anonymous",
  Length: String(bestLength),
});
const Gray = (_: number): Fill<typeof Drawing, "Gray row"> => ({});

/** What is the page's own, on a desk as on a phone. */
function best({ runs, ...around }: Around & State) {
  const { error } = runs;
  const isOld = around.who === "too old";
  const rows = rankedIn(runs);
  const filled = rows?.length === 0 ? "empty" : "filled";
  // What is there stays there when a later question fails
  const hasFailed = (isOld || error !== undefined) && (rows ?? []).length === 0;
  return {
    Best: hasFailed ? "failed" : "there",
    Runs: rows === undefined ? "loading" : filled,
    Loading: around.isSlow ? "slow" : null,
    Run: each(rows, Run, around.me),
    "Gray row": each([1, 2, 3, 4, 5], Gray),
    ...sorry(around, error, again),
  } as const;
}

let watching: ReturnType<typeof watchRuns> | undefined;
const again = (): void => {
  watching?.again();
};
const scores: OurPage<"/scores", State> = {
  tab: "High Scores",
  skin: ({ puts }) => puts(look),
  // Whoever comes back sees at once what was there
  start: (_, before) => ({ runs: before?.runs ?? {} }),
  follow: (set) => {
    watching = watchRuns(connection, (runs) => {
      set(() => ({ runs }));
    });
    return watching.end;
  },
  show: (now, set) =>
    isPhone(now)
      ? fill(Drawing, "High Scores phone", { ...onPhone(now, frame, set), Main: best(now) })
      : fill(Drawing, "High Scores", { ...onDesk(now, frame, set), ...best(now) }),
};
export default scores;
export { look };
