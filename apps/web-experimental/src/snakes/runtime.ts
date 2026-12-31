// Browser runtime for the snakes on the home page. Loaded lazily by `snakes.ts` only after `engine.isDrawing` becomes true, so
// pre-script HTML, other pages, and devices without WebGL load zero bytes of it.
import type { Pencil, Point, SketchRoom } from "@fitzzero/quickdraw-ui/sketch";
import { engine } from "../pages/engine";
import { type SnakeColors, colorsIn, dyed, halfWidthOf } from "./colors";
import { drawWorld } from "./draw";
import { SnakeWorld } from "./life";
import { measureLayout, scrollAndKey } from "./measure";

/** Wait after the engine's first picture so pre-script-to-script handoff stays still, then fade in. */
const ARRIVES_AFTER = 4800;
const FADES_IN = 550;
const PAUSE = 1000;
const GLIDES = 900;
const PICTURES = 12;
const [SLOW, TOO_SLOW] = [25, 60];

const world = new SnakeWorld();
let since: number | undefined;
let lastTime: number | undefined;
let lastColors: SnakeColors | undefined;
let hasSeenLook = false;
let glidingUntil = 0;
let lastQuickKey = "";
let currentScroll = 0;
let lastViewHigh = 800;
let pointer: Point | undefined;
let lastPointerAt = -Infinity;
let lastTouchAt = 0;
let dialogOpen = false;
let aboveReady = false;
let calmMode = false;
let notifyAbove: (() => void) | undefined;
let arrivalTimer: ReturnType<typeof setTimeout> | undefined;

let wakeTimer: ReturnType<typeof setTimeout> | undefined;
let wakeDueAt = Infinity;
let queuedFrame = false;
let sleeping = false;

const frameDeltas: number[] = [];
let isTired = false;
let minEvery = 0;
let lastSteppedAt = -Infinity;

function clearScheduled(): void {
  if (wakeTimer !== undefined) {
    clearTimeout(wakeTimer);
    wakeTimer = undefined;
  }
  wakeDueAt = Infinity;
}

function clearArrival(): void {
  if (arrivalTimer !== undefined) {
    clearTimeout(arrivalTimer);
    arrivalTimer = undefined;
  }
}

function requestPicture(delayMs: number): void {
  if (!engine.isDrawing || isTired || delayMs >= Infinity) {
    sleeping = true;
    clearScheduled();
    return;
  }
  if (delayMs <= 0) {
    sleeping = false;
    if (queuedFrame) return;
    queuedFrame = true;
    clearScheduled();
    queueMicrotask(() => {
      queuedFrame = false;
      if (engine.isDrawing && !isTired) engine.redraw();
    });
    return;
  }
  sleeping = delayMs > 34;
  const now = performance.now();
  const due = now + delayMs;
  if (due >= wakeDueAt - 8) return;
  clearScheduled();
  wakeDueAt = due;
  wakeTimer = setTimeout(() => {
    wakeTimer = undefined;
    wakeDueAt = Infinity;
    if (engine.isDrawing && !isTired) engine.redraw();
  }, delayMs);
}

function pace(byMs: number): void {
  if (byMs > PAUSE) {
    frameDeltas.length = 0;
    minEvery = 0;
    isTired = false;
    return;
  }
  frameDeltas.push(byMs);
  if (frameDeltas.length < PICTURES) return;
  const sorted = [...frameDeltas].sort((a, b) => a - b);
  const middle = sorted[PICTURES / 2] ?? 0;
  frameDeltas.length = 0;
  isTired = middle > TOO_SLOW;
  if (isTired) clearScheduled();
  if (middle > SLOW) minEvery = 33;
}

function noteTouch(): void {
  const now = performance.now();
  lastTouchAt = now;
  if (isTired && now - (lastTime ?? 0) > PAUSE) {
    frameDeltas.length = 0;
    minEvery = 0;
    isTired = false;
    requestPicture(0);
    return;
  }
  if (!aboveReady || isTired || calmMode || queuedFrame) return;
  if (sleeping && wakeTimer !== undefined) {
    clearScheduled();
  }
  if (wakeTimer === undefined) {
    const sleptSec = lastTime === undefined ? 0 : Math.max(0, (now - lastTime) / 1000);
    requestPicture(world.nextWaitMs(currentScroll, lastViewHigh, 0, calmMode, sleptSec));
  }
}

function onPointerMove({ pointerType, clientX, clientY }: PointerEvent): void {
  noteTouch();
  if (pointerType !== "mouse") return;
  pointer = [clientX, clientY];
  lastPointerAt = performance.now();
  if (world.ground === null || isTired) return;
  const pageY = clientY + currentScroll;
  const trigger = world.ground.isPhone ? 52 : 70;
  const wakesOne = world.list.some(
    (k) =>
      k.still &&
      k.joints.some((j) => Math.abs(j.x - clientX) < trigger && Math.abs(j.y - pageY) < trigger),
  );
  if (wakesOne) requestPicture(0);
}

function onWheel(): void {
  lastPointerAt = -Infinity;
  noteTouch();
}

function onPointerLeave(): void {
  pointer = undefined;
  lastPointerAt = -Infinity;
}

let listening = false;
export function startListening(onAboveReady: () => void): () => void {
  notifyAbove = onAboveReady;
  if (lastTouchAt === 0) lastTouchAt = performance.now();
  if (aboveReady) {
    onAboveReady();
  } else {
    arrivalTimer ??= setTimeout(() => {
      arrivalTimer = undefined;
      if (!engine.isDrawing || isTired) return;
      aboveReady = true;
      notifyAbove?.();
    }, ARRIVES_AFTER);
  }
  if (!listening) {
    listening = true;
    addEventListener("pointermove", onPointerMove, { passive: true });
    addEventListener("wheel", onWheel, { capture: true, passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    for (const eventName of ["pointerdown", "keydown", "touchstart"] as const) {
      addEventListener(eventName, noteTouch, { capture: true, passive: true });
    }
  }
  return () => {
    clearArrival();
    clearScheduled();
    if (listening) {
      listening = false;
      removeEventListener("pointermove", onPointerMove);
      removeEventListener("wheel", onWheel, { capture: true });
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
      for (const eventName of ["pointerdown", "keydown", "touchstart"] as const) {
        removeEventListener(eventName, noteTouch, { capture: true });
      }
    }
    pointer = undefined;
    lastPointerAt = -Infinity;
    lastTouchAt = 0;
    glidingUntil = 0;
    hasSeenLook = false;
    lastColors = undefined;
    since = undefined;
    lastTime = undefined;
    lastSteppedAt = -Infinity;
    cachedTime = -1;
    cachedMuch = 0;
    lastQuickKey = "";
    aboveReady = false;
    notifyAbove = undefined;
    sleeping = false;
    isTired = false;
    minEvery = 0;
    frameDeltas.length = 0;
  };
}

export function setOverlayOpen(isOpen: boolean): void {
  if (dialogOpen !== isOpen) {
    dialogOpen = isOpen;
    lastTouchAt = performance.now();
  }
}

export function isAboveReady(): boolean {
  return aboveReady;
}

function syncGround(room: SketchRoom, colors: SnakeColors | undefined): boolean {
  const isBook = colors !== undefined && (colors["folds of a snake"] & 255) > 0;
  const quick = scrollAndKey(room, isBook);
  if (quick === undefined) return false;
  currentScroll = quick.scroll;
  const half = halfWidthOf(colors, room.wide < 700);
  if (
    world.ground !== null &&
    quick.quickKey === lastQuickKey &&
    Math.abs(world.r - half) < 0.05 &&
    world.list.length > 0
  ) {
    return true;
  }
  const measured = measureLayout(room, isBook);
  if (measured === undefined) return false;
  lastQuickKey = quick.quickKey;
  currentScroll = measured.scroll;
  world.syncLayout(measured.layout, half, room.isCalm);
  return true;
}

function noteLookChange(time: number, colors: SnakeColors | undefined): void {
  if (hasSeenLook && colors !== lastColors && lastColors !== undefined && colors !== undefined) {
    glidingUntil = time + GLIDES;
  }
  hasSeenLook = true;
  lastColors = colors;
}

function stepWorldFrame(
  room: SketchRoom,
  colors: SnakeColors | undefined,
  byMs: number,
  idle: number,
): void {
  if (byMs <= 0.5 || room.isCalm || isTired) return;
  const wasSleeping = sleeping || byMs > 120;
  if (wasSleeping && byMs > 45) {
    world.wakeAfterSleep(Math.min(60, byMs / 1000));
  }
  if (!wasSleeping && room.time < lastSteppedAt + minEvery) return;
  lastSteppedAt = room.time;
  const dt = wasSleeping ? 0.016 : Math.min(50, byMs) / 1000;
  const pacePx = colors === undefined ? 34 : dyed(colors).pace;
  const activePointer =
    pointer !== undefined && performance.now() - lastPointerAt < 1200 ? pointer : null;
  world.step(dt, {
    pace: pacePx,
    scroll: currentScroll,
    viewHigh: room.high,
    pointer: activePointer,
    idle,
    isBusy: room.time < glidingUntil,
    isCalm: room.isCalm,
  });
}

function ensureArrivalTime(time: number, isCalm: boolean): number {
  const now = performance.now();
  if (since === undefined) {
    since = time;
    if (lastTouchAt <= 0) lastTouchAt = now;
    lastTime = now;
  }
  const byMs = now - (lastTime ?? now);
  if (byMs > 0.5) {
    if (!sleeping && !isCalm) pace(byMs);
    lastTime = now;
  }
  return byMs;
}

function scheduleAfterStep(fadeMuch: number, idle: number, isCalm: boolean, high: number): void {
  if (isTired || isCalm) return;
  const waitMs = fadeMuch < 1 ? 0 : world.nextWaitMs(currentScroll, high, idle, isCalm);
  requestPicture(waitMs);
}

function advanceForFrame(room: SketchRoom, colors: SnakeColors | undefined): number {
  const { time, isCalm } = room;
  calmMode = isCalm;
  lastViewHigh = room.high;
  if (!aboveReady || !syncGround(room, colors)) return 0;
  const byMs = ensureArrivalTime(time, isCalm);

  noteLookChange(time, colors);
  const idle = dialogOpen ? 0 : Math.max(0, (performance.now() - lastTouchAt) / 1000);
  stepWorldFrame(room, colors, byMs, idle);

  const elapsed = time - (since ?? time);
  const fadeMuch = isCalm ? 1 : Math.min(1, elapsed / FADES_IN);
  scheduleAfterStep(fadeMuch, idle, isCalm, room.high);
  return fadeMuch;
}

let cachedTime = -1;
let cachedMuch = 0;

export function drawLayer(pen: Pencil, room: SketchRoom, isFront: boolean): void {
  if (!engine.isDrawing) return;
  const first = room.rectOf("First screen");
  if (first !== undefined) {
    currentScroll = (first.x <= 16 ? 72 : 80) - first.y;
  }
  const colors = colorsIn(room.paper);
  if (room.time !== cachedTime) {
    cachedTime = room.time;
    cachedMuch = advanceForFrame(room, colors);
  }
  if (cachedMuch <= 0) return;
  drawWorld(pen, world, {
    wide: room.wide,
    high: room.high,
    scroll: currentScroll,
    isFront,
    colors,
    paperInk: room.paper.ink,
    paperGround: room.paper.ground,
    much: cachedMuch,
  });
}
