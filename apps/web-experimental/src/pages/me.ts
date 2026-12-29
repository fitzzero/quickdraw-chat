// What somebody can change about themselves. It knows no page, so a test runs it against the real server.
import {
  type QuickdrawConnection,
  holdEntity,
  liveStoreOf,
  mutationOf,
} from "@fitzzero/quickdraw-core/client/core";
import { userContract } from "@project/shared";

/** The server takes no longer name. */
export const LONGEST = 50;

/**
 * Gives me another name, and says when somebody else has it already. Whoever shows my row shows the new
 * one at once, and the old one again when it's taken or the server refuses.
 */
export async function rename(
  connection: QuickdrawConnection,
  id: string,
  name: string,
): Promise<"taken" | undefined> {
  const store = liveStoreOf(connection);
  const updating = mutationOf(store, {
    contract: userContract,
    method: "updateUser",
    optimistic: ({ id: mine, data }, cache) => {
      cache.patchEntity(mine, data);
    },
  });
  const answer = await updating.mutateAsync({ id, data: { name } });
  if (!("error" in answer)) return undefined;
  // quickdraw-5.0 finding: a "no" that is an answer and no error counts as done, so what the call has shown
  // at once would stay for ten more seconds. It goes when the row is asked for once more
  const row = holdEntity(store, { contract: userContract, id }, () => undefined);
  await row.refresh();
  row.release();
  return "taken";
}
