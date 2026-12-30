// The tree on the home page: half leaves, half wires. It leans a little to the mouse, it breathes, and light runs through
// it. What it looks like stands in each look (`TreeColors`), and what only it needs is in this folder.
//
// An app with a sign of its own takes it out with one line (../pages/home-sketches.ts), and then the folder can go.
import { type Pencil, type SketchRoom, sketch } from "@fitzzero/quickdraw-ui/sketch";
import type { TreeColors } from "../looks/look";
import { engine } from "../pages/engine";
import { colorsIn } from "./colors";
import { AT_REST, type Pose, drawLines, drawPlain } from "./plain";

/** In milliseconds: so long the leaves take to come, once the engine draws and their code is there. */
const COMES = 600;
/** So long the page takes to put another look on. The tree stands still meanwhile, and glides with it. */
const GLIDES = 950;

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
/** How it stands, and where it leans to. */
const pose: Mutable<Pose> = { turn: 0, over: 0, time: 0 };
const goal = { turn: 0, over: 0 };
const within = (one: number): number => Math.max(-1, Math.min(1, one));
function leanTo({ pointerType, clientX, clientY }: PointerEvent): void {
  if (pointerType !== "mouse") return;
  goal.turn = within((clientX / innerWidth - 0.5) * 2) * 0.34;
  goal.over = within((clientY / innerHeight - 0.35) * 1.6) * -0.16;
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

/** The real tree, whose code comes once somebody can see it. Until then, and if it never comes, the plain one stays. */
let body: typeof import("./body") | undefined;
let isAsked = false;
function ask(): void {
  if (isAsked) return;
  isAsked = true;
  addEventListener("pointermove", leanTo, { passive: true });
  document.documentElement.addEventListener("pointerleave", letGo);
  import("./body").then(
    (code) => {
      body = code;
      engine.redraw();
    },
    () => {
      isAsked = false;
    },
  );
}

/** What quickdraw-ui knows of it. With `every`, so many milliseconds lie between two pictures at least. */
const how: { readonly key: string; every?: number } = { key: "tree" };
/** So many pictures say how fast a device is, by the milliseconds from each to the next one. */
const PICTURES = 12;
const [SLOW, TOO_SLOW] = [25, 60];
const took: number[] = [];
/**
 * A slow device gets 30 pictures a second. When that's still too much for it, as for one that has no graphics card and lets its
 * processor draw, the tree stands still. After a pause, it tries once more.
 */
function isTired(by: number): boolean {
  if (by > 1000) took.length = 0;
  else took.push(by);
  if (took.length < PICTURES) return false;
  const middle = [...took].sort((one, other) => one - other)[PICTURES / 2] ?? 0;
  if (middle > TOO_SLOW) return true;
  if (middle > SLOW) how.every = 33;
  took.length = 0;
  return false;
}

/** When it was drawn last, in which colors, since when it's there, and until when it stands still. */
const known: { at?: number; colors?: TreeColors | undefined; since?: number; still: number } = {
  still: 0,
};
/** Moves it on to this moment. Says how long it rests after that, which can be for good. */
function moveOn(time: number, colors: TreeColors | undefined): number {
  const by = time - (known.at ?? time);
  // From a drawing in lines and to one, a page changes at once, and nothing glides
  if (known.colors && colors && known.colors !== colors) known.still = time + GLIDES;
  [known.at, known.colors] = [time, colors];
  if (known.still > time) return known.still - time;
  live(by);
  engine.isTired = isTired(by);
  return engine.isTired ? Infinity : 0;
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

function draw(pen: Pencil, room: SketchRoom): void {
  const { time, isCalm, paper } = room;
  const colors = colorsIn(paper);
  if (engine.isDrawing) ask();
  const real = engine.isDrawing ? body : undefined;
  const isMoving = engine.isDrawing && !isCalm && (colors === undefined || real !== undefined);
  const rests = isMoving ? moveOn(time, colors) : Infinity;
  const own = isMoving ? pose : AT_REST;
  if (colors === undefined) drawLines(pen, room, paper.ink, own);
  else {
    // The plain one only goes once the real one is all there in front of it
    const part = real === undefined ? 0 : isMoving ? comes(time) : 1;
    if (part < 1) drawPlain(pen, room, colors, Math.min(1, 2 - 2 * part));
    if (part > 0) {
      const isHeld = known.still > time;
      real?.drawBody(pen, room, colors, { pose: own, much: Math.min(1, part / 0.6), isHeld });
    }
  }
  goOn(rests);
}
/** Nobody hears of it, because the app's name stands below it. */
export const tree = sketch("", draw, how);
