// Who draws the page right now: quickdraw-ui's engine, or the browser. That one does it until the engine has come, on
// paper, and without a graphics card. Whatever code draws by itself can ask here.

export const engine = {
  isDrawing: false,
  /** A picture takes it so long that nothing should move by itself (../tree/tree.ts). */
  isTired: false,
  /** All that code draws is drawn once more. There's nobody for that before the page has begun (pages-page.ts). */
  redraw: (): void => undefined,
  /** quickdraw-ui says so right after the engine's first picture, and right before the browser takes over again. */
  turn: (isDrawing: boolean): void => {
    engine.isDrawing = isDrawing;
    // It's still in the middle of its work
    if (isDrawing) {
      queueMicrotask(() => {
        engine.redraw();
      });
    }
  },
};
