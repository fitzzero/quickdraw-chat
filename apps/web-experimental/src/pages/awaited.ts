// How many chats stood in the menu when somebody was signed in on this device the last time. So their
// places are there from the first picture on, and nothing moves when they come. It's a number and nothing
// else, because the next person here would see the rest before the server has said who that is.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { onDevice } from "../storage";
import { type Around, Frame } from "./frame";

/** The pages' HTML asks for the same, before their script is there (scripts/written.ts). */
const KEPT = "quickdraw-awaited";

function awaitedChats(): number | undefined {
  const kept = onDevice.get(KEPT) ?? "";
  return /^[0-3]$/.test(kept) ? Number(kept) : undefined;
}
/** Whoever isn't signed in any more, or has only come to play, has none. */
function keepAwaited({ who, chats }: Around): void {
  if (typeof who === "string" ? who === "nobody" : who.isGuest) onDevice.remove(KEPT);
  else if (typeof who !== "string" && typeof chats !== "string") {
    onDevice.set(KEPT, String(chats.length));
  }
}

/** The frame around all pages, with what the device remembers. */
export function frameOn(connection: QuickdrawConnection): Frame {
  const frame = new Frame(connection);
  frame.set({ awaited: awaitedChats() });
  frame.follow(keepAwaited);
  return frame;
}
