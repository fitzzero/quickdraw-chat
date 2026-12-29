/**
 * Whoever keeps the server busy with a board waits ten times as long for their
 * next turn. How long real strokes take depends on the machine, and so does the
 * wait after them. This takes a turn that lasts as long on every machine.
 */

import type { AppPrincipal } from "../../quickdraw.js";
import { boards } from "../../services/board/rooms.js";

const WORK = 50;

/** Keeps the server busy for somebody. Their next stroke then waits for half a second. */
export async function takeATurn(principal: AppPrincipal): Promise<void> {
  const { signal } = new AbortController();
  await boards().inTurn({ principal, signal }, () => {
    const until = performance.now() + WORK;
    while (performance.now() < until) continue;
  });
}
