// What somebody can change about themselves. It knows no page.
import {
  type EditsIn,
  type QuickdrawConnection,
  editsOf,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { userContract } from "@project/shared";
import { whyOf } from "../standard";

/** My name, from its first letter until the server has it. Then `onSaved` hears of it, unless somebody types on. */
export const renamingOf = (connection: QuickdrawConnection, onSaved: () => void) =>
  editsOf(liveStoreOf(connection), {
    contract: userContract,
    method: "updateUser",
    key: "data",
    saves: "together",
    why: whyOf,
    // In the server's words, before it's asked: a new name is there at once, and so the menu would have none until the
    // server has refused it
    check: { name: (name) => (name?.trim() === "" ? "Give yourself a name" : undefined) },
    refused: (answer) => ("error" in answer ? "That name is already taken" : undefined),
    onSaved,
  });
export type Renaming = EditsIn<ReturnType<typeof renamingOf>>;
