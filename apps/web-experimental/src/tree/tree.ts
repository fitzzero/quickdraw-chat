// The tree on the home page: half leaves, half wires. It leans a little to the mouse, it breathes, and light runs through
// it. What it looks like stands in each look (`TreeColors`), and what only it needs is in this folder.
//
// An app with a sign of its own takes it out with one line (../pages/home-sketches.ts), and then the folder can go.
import { type Pencil, type SketchRoom, sketch } from "@fitzzero/quickdraw-ui/sketch";
import type { TreeColors } from "../looks/look";
import { engine } from "../pages/engine";
import { colorsIn } from "./colors";
import { AT_REST, type Pose, drawLines, drawPlain } from "./plain";

/** In milliseconds: after so long without a picture, it was a pause. */
const PAUSE = 1000;
/** So long the leaves take to come, once the engine draws and their code is there. */
const COMES = 600;
/** So long the page takes to put another look on. The tree stands still meanwhile, and glides with it. */
const GLIDES = 950;

/** When it was drawn last, in which colors, since when it's there, and until when it stands still. */
const known: { at?: number; colors?: TreeColors | undefined; since?: number; still: number } = {
  still: 0,
};
type Mutable<T> = { -readonly [K in keyof T]: T[K] };
/** How it stands, and where it leans to. */
const pose: Mutable<Pose> = { turn: 0, over: 0, time: 0 };
const goal = { turn: 0, over: 0 };
const within = (one: number): number => Math.max(-1, Math.min(1, one));
function leanTo({ pointerType, clientX, clientY }: PointerEvent): void {
  if (pointerType !== "mouse") return;
  goal.turn = within((clientX / innerWidth - 0.5) * 2) * 0.34;
  goal.over = within((clientY / innerHeight - 0.35) * 1.6) * -0.16;
  if (isTired && performance.now() - (known.at ?? 0) > PAUSE) engine.redraw();
}
function letGo(): void {
  [goal.turn, goal.over] = [0, 0];
}
/** Goes on by so many milliseconds. It doesn't make up for a pause. And it sways by itself, too. */
function live(took: number): void {
  const by = Math.min(50, took) / 1000;
  pose.time += by;
  const part = 1 - Math.exp(-5 * by);
  pose.turn += (goal.turn + Math.sin(pose.time * 0.42) * 0.1 - pose.turn) * part;
  pose.over += (goal.over + Math.sin(pose.time * 0.31) * 0.03 - pose.over) * part;
}

/** From its first picture on, it hears where the mouse is. */
let hears = false;
function listen(): void {
  if (hears) return;
  hears = true;
  addEventListener("pointermove", leanTo, { passive: true });
  document.documentElement.addEventListener("pointerleave", letGo);
}

/** The real tree. Its code comes once somebody can see it, and a drawing in thin lines needs none of it. */
let body: typeof import("./body") | undefined;
let isAsked = false;
function ask(): void {
  if (isAsked) return;
  isAsked = true;
  import("./body").then(
    (code) => {
      body = code;
      engine.redraw();
    },
    // As after a deploy. Then the plain one stays, until somebody loads the page again
    () => undefined,
  );
}

/** What quickdraw-ui knows of it: at least so many milliseconds lie between two pictures. */
const how = { key: "tree", every: 0 };
/** So many pictures say how fast a device is, by the milliseconds from each to the next one. */
const PICTURES = 12;
const [SLOW, TOO_SLOW] = [25, 60];
const took: number[] = [];
let isTired = false;
/**
 * A slow device gets 30 pictures a second. When that's still too much for it, as for one that has no graphics card and lets its
 * processor draw, the tree stands still. It can also just have been busy. So after a pause, all of that begins anew: when
 * somebody sees the tree again, or moves their mouse.
 */
function pace(by: number): void {
  if (by > PAUSE) {
    [took.length, how.every, isTired] = [0, 0, false];
    return;
  }
  took.push(by);
  if (took.length < PICTURES) return;
  const middle = [...took].sort((one, other) => one - other)[PICTURES / 2] ?? 0;
  took.length = 0;
  isTired = middle > TOO_SLOW;
  if (middle > SLOW) how.every = 33;
}

/** Moves it on to this moment. Says how long it rests after that, which can be until somebody does something. */
function moveOn(time: number, colors: TreeColors | undefined): number {
  const by = time - (known.at ?? time);
  // From a drawing in lines and to one, a page changes at once, and nothing glides
  if (known.colors && colors && known.colors !== colors) known.still = time + GLIDES;
  [known.at, known.colors] = [time, colors];
  if (known.still > time) return known.still - time;
  live(by);
  pace(by);
  return isTired ? Infinity : 0;
}
/** How much one sees of the real one by now, from 0 to 1. */
function comes(time: number): number {
  known.since ??= time;
  return Math.min(1, (time - known.since) / COMES);
}
/**
 * Asks for one more picture. The engine is still in the middle of this one, and draws the next one with the next frame of the
 * screen. When nobody sees the tree by then, it isn't in there, and rests until they do.
 */
function goOn(after: number): void {
  const next = (): void => {
    engine.redraw();
  };
  if (after === 0) queueMicrotask(next);
  else if (after < Infinity) setTimeout(next, after);
}

/** The real one comes in front of the plain one, and that one only goes once all of the other is there: `part` is 1 then. */
function drawBoth(
  pen: Pencil,
  room: SketchRoom,
  colors: TreeColors,
  own: Pose,
  part: number,
): void {
  if (part < 1) drawPlain(pen, room, colors, Math.min(1, 2 - 2 * part));
  if (part === 0) return;
  const isHeld = known.still > room.time;
  body?.drawBody(pen, room, colors, { pose: own, much: Math.min(1, part / 0.6), isHeld });
}
function draw(pen: Pencil, room: SketchRoom): void {
  const { time, isCalm, paper } = room;
  const colors = colorsIn(paper);
  if (engine.isDrawing) listen();
  if (engine.isDrawing && colors !== undefined) ask();
  const isThere = engine.isDrawing && (colors === undefined || body !== undefined);
  const isMoving = isThere && !isCalm;
  const rests = isMoving ? moveOn(time, colors) : Infinity;
  const own = isMoving ? pose : AT_REST;
  if (colors === undefined) drawLines(pen, room, paper.ink, own);
  else drawBoth(pen, room, colors, own, isMoving ? comes(time) : Number(isThere));
  goOn(rests);
}
/** Nobody hears of it, because the app's name stands below it. */
export const tree = sketch("", draw, how);
