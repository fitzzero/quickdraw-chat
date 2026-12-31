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
    refused: (answer) => ("error" in answer ? "That name is already taken" : undefined),
    onSaved,
  });
export type Renaming = EditsIn<ReturnType<typeof renamingOf>>;
