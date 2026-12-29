// A world's best runs, live from the server. It knows no page, so a test runs it against the real one.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { GLOBAL_WORLD_ID, type HighScoreEntry, gameContract } from "@project/shared";
import { type Answer, type Watching, watchQuery } from "../watched";

export type Runs = Answer<readonly HighScoreEntry[]>;
/** A row doesn't hear where it stands in the list, so its item knows that. */
export interface Ranked extends HighScoreEntry {
  readonly id: string;
  readonly rank: number;
}
export const rankedIn = ({ data }: Runs): readonly Ranked[] | undefined =>
  data?.map((one, k) => ({ ...one, id: one.userId, rank: k + 1 }));

export const watchRuns = (connection: QuickdrawConnection, show: (runs: Runs) => void): Watching =>
  watchQuery<readonly HighScoreEntry[]>(
    connection,
    {
      service: gameContract.name,
      method: "getHighScores",
      input: { worldId: GLOBAL_WORLD_ID, limit: 25 },
      models: ["gameScore"],
    },
    show,
  );
