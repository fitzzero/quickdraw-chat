// What somebody can change about themselves. It knows no page, so a test runs it against the real server.
import { type QuickdrawConnection, callData } from "@fitzzero/quickdraw-core/client/core";
import { userContract } from "@project/shared";

/** The server takes no longer name. */
export const LONGEST = 50;

/** Gives me another name, and says when somebody else has it already. Everybody hears of it by itself. */
export async function rename(
  connection: QuickdrawConnection,
  id: string,
  name: string,
): Promise<"taken" | undefined> {
  const call = { service: userContract.name, method: "updateUser", kind: "mutation" } as const;
  const input = { id, data: { name } };
  const answer = await callData<{ error?: "name_taken" }>(connection, { ...call, input });
  return answer.error === undefined ? undefined : "taken";
}
