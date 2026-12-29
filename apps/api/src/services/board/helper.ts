/**
 * Whose matter a thread is. Only one agent takes it, or two of them would draw the same
 * answer.
 */

import type { Kept } from "@fitzzero/quickdraw-ui/board";
import type { Helper } from "./matters.js";
import { before } from "./pins.js";

/** An agent that is there. */
export interface Here extends Helper {
  /** One whose person may only look can't draw what somebody asks for. */
  readonly canDraw: boolean;
  readonly isWaiting: boolean;
  /** Up to when it was told what somebody has said to it. */
  readonly told: number;
  /** Since when it has done nothing but wait. */
  readonly since: number;
}

/**
 * Who takes a matter about these boxes: the agent that has it, if it's there. Otherwise the
 * one that has drawn at them last, or else the one that has waited longest.
 */
export function helperFor(
  boxes: readonly string[],
  had: Helper | undefined,
  here: readonly Here[],
  strokes: readonly Kept[],
): Helper | undefined {
  if (had !== undefined && here.some(({ page }) => page === had.page)) return had;
  const able = here.filter(({ canDraw }) => canDraw);
  const all = able.length > 0 ? able : here;
  const drew = drewLast(boxes, new Set(all.map(({ page }) => page)), strokes);
  const waiting = all.filter(({ isWaiting }) => isWaiting);
  const longest = (waiting.length > 0 ? [...waiting] : [...all])
    .sort((one, other) => one.since - other.since)
    .at(0);
  const mine = all.find(({ page }) => page === drew) ?? longest;
  return mine && { page: mine.page, who: mine.who };
}

/** Which of these pages has drawn at one of these boxes last. */
function drewLast(
  boxes: readonly string[],
  pages: ReadonlySet<string>,
  strokes: readonly Kept[],
): string | undefined {
  let here = boxes;
  for (const kept of [...strokes].reverse()) {
    if (here.length === 0) return undefined;
    const was = here.map((box) => before(box, kept));
    const { page } = kept.stroke;
    if (pages.has(page) && was.some(({ isDrawn }) => isDrawn)) return page;
    here = was.flatMap(({ on }) => on ?? []);
  }
  return undefined;
}
