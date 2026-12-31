// Small door to the snakes on the home page. Until the engine draws (`engine.isDrawing`), nothing of `./runtime` is asked for:
// pre-script HTML stays untouched, other pages load none of it, and without a graphics card there are no snakes.
import { type Pencil, type Sketch, type SketchRoom, sketch } from "@fitzzero/quickdraw-ui/sketch";
import { engine } from "../pages/engine";

let runtime: typeof import("./runtime") | undefined;
let asked = false;
let onReady: (() => void) | undefined;
let stopRuntime: (() => void) | undefined;
let overlayOpen = false;

function ensureLoaded(): void {
  if (asked || !engine.isDrawing) return;
  asked = true;
  import("./runtime").then(
    (loaded) => {
      runtime = loaded;
      runtime.setOverlayOpen(overlayOpen);
      if (onReady !== undefined) {
        stopRuntime = runtime.startListening(onReady);
      }
    },
    // As after a deploy when an old chunk is gone: never ask again in a loop
    () => undefined,
  );
}

const aboveSketch: Sketch = sketch(
  "",
  (pen, room) => {
    runtime?.drawLayer(pen, room, true);
  },
  { key: "snakes-above" },
);

/** True once the lazy runtime has arrived and is ready to draw behind and over the home page. */
export function hasSnakesBehind(): boolean {
  return engine.isDrawing && runtime !== undefined && runtime.isAboveReady();
}

/** Draws what lies on the page and under the cards. Composed behind the page beside the mouse light. */
export function drawSnakesBehind(pen: Pencil, room: SketchRoom): void {
  if (!engine.isDrawing) return;
  runtime?.drawLayer(pen, room, false);
}

/** What lies in `Above` over the cards of the home page, or `false` until the snakes arrive. */
export function overHome(isDialogOrMenuOpen: boolean): Sketch | false {
  overlayOpen = isDialogOrMenuOpen;
  runtime?.setOverlayOpen(isDialogOrMenuOpen);
  return hasSnakesBehind() ? aboveSketch : false;
}

/** Listens while somebody is on the home page, and wakes the screen once the engine draws and the snakes arrive. */
export function watchSnakes(wake: () => void): () => void {
  onReady = wake;
  const stopWaiting = engine.whenDrawing(() => {
    ensureLoaded();
    if (runtime !== undefined && stopRuntime === undefined) {
      stopRuntime = runtime.startListening(wake);
    }
  });
  return () => {
    stopWaiting();
    stopRuntime?.();
    stopRuntime = undefined;
    onReady = undefined;
  };
}
