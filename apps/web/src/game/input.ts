/**
 * The player's input: the snake steers toward the pointer, and boosts
 * while the primary button or Space is held. Sampled by the core once per
 * predicted step, never on the event: a step reads the pointer where it is
 * now.
 */

import type { GameClientInput } from "@project/shared";

/** Within this many px of the head, the pointer steers nowhere new. */
const DEAD_ZONE_PX = 4;

export class PointerInput {
  private pointer: { x: number; y: number } | null = null;
  private pointerDown = false;
  private spaceDown = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(
    canvas: HTMLCanvasElement,
    private readonly worldPointAt: (clientX: number, clientY: number) => { x: number; y: number },
  ) {
    // the pointer steers from anywhere on the page, not only over the canvas
    this.listenWindow("pointermove", (event) => {
      this.pointer = { x: event.clientX, y: event.clientY };
    });
    this.listenCanvas(canvas, "pointerdown", (event) => {
      if (event.button !== 0) return;
      this.pointerDown = true;
      this.pointer = { x: event.clientX, y: event.clientY };
      canvas.focus();
    });
    this.listenWindow("pointerup", (event) => {
      if (event.button === 0) this.pointerDown = false;
    });
    this.listenWindow("pointercancel", () => {
      this.pointerDown = false;
    });
    // Space boosts while the canvas holds the keyboard (the chat overlay
    // hands it back when it closes)
    this.listenCanvas(canvas, "keydown", (event) => {
      if (event.code !== "Space") return;
      event.preventDefault();
      this.spaceDown = true;
    });
    this.listenCanvas(canvas, "keyup", (event) => {
      if (event.code === "Space") this.spaceDown = false;
    });
    this.listenCanvas(canvas, "blur", () => {
      this.spaceDown = false;
    });
    this.listenWindow("blur", () => {
      this.spaceDown = false;
      this.pointerDown = false;
    });
  }

  /** One step's input: aim from the head toward the pointer (the heading when it is on the head), and the boost. */
  public sample(head: { x: number; y: number }, dir: { dx: number; dy: number }): GameClientInput {
    const boost = this.pointerDown || this.spaceDown;
    if (this.pointer === null) return { dx: dir.dx, dy: dir.dy, boost };
    const target = this.worldPointAt(this.pointer.x, this.pointer.y);
    let dx = target.x - head.x;
    let dy = target.y - head.y;
    const mag = Math.hypot(dx, dy);
    if (mag < DEAD_ZONE_PX) return { dx: dir.dx, dy: dir.dy, boost };
    dx /= mag;
    dy /= mag;
    return { dx, dy, boost };
  }

  public destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }

  private listenWindow<K extends keyof WindowEventMap>(
    type: K,
    handler: (event: WindowEventMap[K]) => void,
  ): void {
    window.addEventListener(type, handler);
    this.cleanups.push(() => {
      window.removeEventListener(type, handler);
    });
  }

  private listenCanvas<K extends keyof HTMLElementEventMap>(
    canvas: HTMLCanvasElement,
    type: K,
    handler: (event: HTMLElementEventMap[K]) => void,
  ): void {
    canvas.addEventListener(type, handler);
    this.cleanups.push(() => {
      canvas.removeEventListener(type, handler);
    });
  }
}
