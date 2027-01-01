// The switch for notifications in this browser: quickdraw's push kit (`pushOf`), with this app's words. It knows no page,
// so a test gives it a browser of its own.
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  type LivePush,
  type PushAttempt,
  PushError,
  type QuickdrawConnection,
  pushOf,
  whyOfPush,
} from "@fitzzero/quickdraw-core/client/core";
import { pushContract } from "@project/shared";
import { whyOf } from "../standard";

export type { PushSnapshot } from "@fitzzero/quickdraw-core/client/core";

const FAILED: Readonly<Record<PushAttempt, string>> = {
  on: "Notifications not switched on: ",
  off: "Notifications not switched off: ",
  test: "Test notification not sent: ",
};

/** Why there are none here, or why what somebody has just tried didn't work, as a sentence. */
function whyNot(error: unknown, attempt?: PushAttempt): string {
  // What the server answers reads as everywhere in this app. But for a push service that it doesn't
  // know, which the kit has a sentence for
  if (attempt !== undefined && error instanceof QuickdrawError && error.code !== "VALIDATION") {
    return FAILED[attempt] + whyOf(error);
  }
  // The standard app says this one too, and one test reads both
  return error instanceof PushError && error.reason === "not_set_up"
    ? "Notifications aren't set up on this server"
    : whyOfPush(error, attempt);
}

/**
 * The switch, and a test. `key` is the server's public one, or nothing when it can't push. `say` hears what went wrong,
 * and that a test has been sent.
 */
export function notificationsOf(
  connection: QuickdrawConnection,
  key: string,
  say: (words: string) => void,
): LivePush {
  const tell = (_: unknown, said: string): void => {
    say(said);
  };
  const words = { why: whyNot, onError: tell, onTest: tell };
  return pushOf(connection, { contract: pushContract, key, ...words });
}
