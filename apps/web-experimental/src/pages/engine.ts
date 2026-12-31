// Who draws the page right now: quickdraw-ui's engine, or the browser. That one does it until the engine has come, on
// paper, and without a graphics card. Whatever code draws by itself can ask here.

const waiting = new Set<() => void>();

export const engine = {
  isDrawing: false,
  /** All that code draws is drawn once more. There's nobody for that before the page has begun (pages-page.ts). */
  redraw: (): void => undefined,
  /** Runs `fn` once quickdraw-ui's engine draws, or never when there's no graphics card. */
  whenDrawing: (fn: () => void): (() => void) => {
    if (engine.isDrawing) fn();
    else waiting.add(fn);
    return () => {
      waiting.delete(fn);
    };
  },
  /** quickdraw-ui says so right after the engine's first picture, and right before the browser takes over again. */
  turn: (isDrawing: boolean): void => {
    engine.isDrawing = isDrawing;
    // It's still in the middle of its work
    if (isDrawing) {
      queueMicrotask(() => {
        for (const fn of waiting) fn();
        waiting.clear();
        engine.redraw();
      });
    }
  },
};
