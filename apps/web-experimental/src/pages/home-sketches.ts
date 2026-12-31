// What code draws on the home page: its sign, and a little light that goes with the mouse.
//
// The sign is the tree. An app with one of its own takes that out with one line, and then the folder ../tree can go:
//
//   import { LOGO as sign } from "../standard";
import { type Pencil, type Point, type SketchRoom, sketch } from "@fitzzero/quickdraw-ui/sketch";
import { AT_MOUSE } from "../looks/look";
// ── quickdraw-game:start ──
import { drawSnakesBehind, hasSnakesBehind, overHome, watchSnakes } from "../snakes/snakes";
// ── quickdraw-game:end ──
import { tree as sign } from "../tree/tree";
import { engine } from "./engine";

/** It stands above the app's name. The tree has another size on a phone, and a logo is small enough for all windows. */
export const signOn = (device: "on a desk" | "on a phone") =>
  ({
    Pitch: "src" in sign ? "with a logo" : device,
    ...{ Tree: sign, "Small tree": sign, "Large logo": sign },
  }) as const;

/** Whatever else lies behind the home page, beside the light at the mouse. */
const behindAll: ((pen: Pencil, room: SketchRoom) => void)[] = [];
const behindChecks: (() => boolean)[] = [];
// ── quickdraw-game:start ──
behindAll.push(drawSnakesBehind);
behindChecks.push(hasSnakesBehind);
export { overHome, watchSnakes };
// ── quickdraw-game:end ──
export const hasBehind = (): boolean => behindChecks.some((check) => check());

/** So far the light shines, in pixels. */
const FAR = 90;
let mouse: Point | undefined;
/** Whether one could see it right now. */
let isLit = true;
/** It lies behind all that stands on the page, so cards cover it. A look without a color for it has none (`atMouse`). */
export const light = sketch(
  "",
  (pen, room) => {
    const { paper, isCalm } = room;
    const ink = paper.things?.[AT_MOUSE] ?? 0;
    isLit = ink > 0 && !isCalm;
    if (mouse && isLit) pen.beam(mouse, mouse, { ink, thick: 0, glow: FAR, shine: 1 });
    for (const draw of behindAll) draw(pen, room);
  },
  { key: "light" },
);
function goTo(to: Point | undefined): void {
  mouse = to;
  if (isLit && engine.isDrawing) engine.redraw();
}
/**
 * Goes with the mouse from now on, and does `begin` once somebody has moved one. Only then the light has to lie on the page, so
 * a phone never has it. Answers with how to stop.
 */
export function lightUp(begin: () => void): () => void {
  const root = document.documentElement;
  let hasBegun = false;
  const move = ({ pointerType, clientX, clientY }: PointerEvent): void => {
    if (pointerType !== "mouse") return;
    if (!hasBegun) begin();
    hasBegun = true;
    goTo([clientX, clientY]);
  };
  const leave = (): void => {
    goTo(undefined);
  };
  addEventListener("pointermove", move, { passive: true });
  root.addEventListener("pointerleave", leave);
  return () => {
    removeEventListener("pointermove", move);
    root.removeEventListener("pointerleave", leave);
    leave();
  };
}
