// Draws the snakes onto the two layers of the home page: what is on the page or under a card goes `behind`, and what is on a
// card or flying in the air goes into `Above`.
import type { Pencil, Point } from "@fitzzero/quickdraw-ui/sketch";
import type { Color } from "../looks/look";
import { JOINTS, type Joint, type Snake } from "./body";
import { type DyedSnakes, type SnakeColors, dyed, mixed, seen } from "./colors";
import { EYE } from "./flight";
import type { SnakeWorld } from "./life";
import type { BoxRect } from "./measure";
import { HEAD_TAPER } from "./taper";

export interface DrawOptions {
  readonly wide: number;
  readonly high: number;
  readonly scroll: number;
  readonly isFront: boolean;
  readonly colors: SnakeColors | undefined;
  readonly paperInk: Color;
  readonly paperGround: Color;
  readonly much: number;
}

interface Projected {
  readonly pt: Point;
  readonly scale: number;
  readonly mine: boolean;
  readonly z: number;
  readonly under: number;
  readonly bank: number;
}

/** Anatomical thickness of joint `k` for a snake with base half-width `r`. */
export function thicknessAt(k: number, r: number): number {
  const head = HEAD_TAPER[k];
  if (head !== undefined) return r * head;
  const u = k / (JOINTS - 1);
  const tail = u > 0.56 ? 1 - ((u - 0.56) / 0.44) ** 1.35 * 0.88 : 1;
  return Math.max(1.5, r * 2 * (1 - u * 0.16) * tail);
}

function isOnCard(joint: Joint, cards: readonly BoxRect[], by: number): boolean {
  if (joint.on < 0 || joint.m < 0.35) return false;
  const card = cards[joint.on];
  if (card === undefined) return false;
  return (
    joint.x > card[0] - by &&
    joint.x < card[2] + by &&
    joint.y > card[1] - by &&
    joint.y < card[3] + by
  );
}

function projectSnake(
  k: Snake,
  r: number,
  cards: readonly BoxRect[],
  opts: DrawOptions,
): readonly Projected[] {
  const cx = opts.wide / 2;
  const cy = opts.high / 2;
  return k.joints.map((j, idx) => {
    const airZ = j.on === -3 ? j.z : 0;
    const scale = airZ > 0 ? EYE / Math.max(240, EYE - airZ) : 1;
    const vy = j.y - opts.scroll;
    const pt: Point = scale === 1 ? [j.x, vy] : [cx + (j.x - cx) * scale, cy + (vy - cy) * scale];
    const inFront = airZ > 3 || isOnCard(j, cards, thicknessAt(idx, r) * 0.55);
    return {
      pt,
      scale,
      mine: inFront === opts.isFront,
      z: airZ,
      under: j.under,
      bank: j.bank,
    };
  });
}

function isVisibleInViewport(
  projected: readonly Projected[],
  wide: number,
  high: number,
  pad: number,
): boolean {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const { pt } of projected) {
    if (pt[0] < x0) x0 = pt[0];
    if (pt[0] > x1) x1 = pt[0];
    if (pt[1] < y0) y0 = pt[1];
    if (pt[1] > y1) y1 = pt[1];
  }
  return x1 >= -pad && x0 <= wide + pad && y1 >= -pad && y0 <= high + pad;
}

function drawBonesSnake(
  pen: Pencil,
  k: Snake,
  r: number,
  pts: readonly Projected[],
  opts: DrawOptions,
): void {
  const ink = seen(opts.paperInk, 0.9 * opts.much);
  const hiddenInk = seen(opts.paperInk, 0.42 * opts.much);
  for (let i = JOINTS - 2; i >= 0; i -= 1) {
    const a = pts[i + 1];
    const b = pts[i];
    if (a === undefined || b === undefined || (!a.mine && !b.mine)) continue;
    const isHidden = !opts.isFront && (a.under > 0 || b.under > 0);
    if (isHidden && i % 2 === 1) continue;
    pen.beam(a.pt, b.pt, {
      ink: isHidden ? hiddenInk : ink,
      thick: 1.55 * ((a.scale + b.scale) / 2),
    });
  }
  if (k.wings) drawWings(pen, k, r, pts, undefined, opts);
  drawHeadDetails(pen, k, r, pts, undefined, opts);
}

function drawGlowOrShadow(
  pen: Pencil,
  pts: readonly Projected[],
  tone: Color,
  dye: DyedSnakes,
  much: number,
): void {
  const headZ = pts[0]?.z ?? 0;
  const avgScale = ((pts[0]?.scale ?? 1) + (pts[12]?.scale ?? 1)) / 2;
  if (dye.glow > 0) {
    const linePts = pts.map((p) => (p.mine ? p.pt : undefined));
    pen.line(linePts, {
      ink: seen(tone, much),
      thick: 0,
      glow: 24 * avgScale,
      shine: 0.52 * dye.glow,
      covers: 0,
    });
    return;
  }
  if ((dye.shadow & 255) === 0) return;
  const dx = 3 + headZ * 0.16;
  const dy = 6 + headZ * 0.22;
  const fade = much / (1 + headZ * 0.0028);
  const shadowPts = pts.map((p): Point | undefined =>
    p.mine ? [p.pt[0] + dx, p.pt[1] + dy] : undefined,
  );
  pen.line(shadowPts, {
    ink: seen(dye.shadow, fade),
    thick: 0,
    glow: 10 + headZ * 0.13,
    shine: 0.85,
    covers: 1,
  });
}

function segmentInk(
  i: number,
  snakeS: number,
  tone: Color,
  darkTone: Color,
  dye: DyedSnakes,
): Color {
  if (dye.folds > 0) {
    if (i % 3 === 0) return mixed(tone, dye.foldLight, 0.38);
    return i % 3 === 1 ? tone : darkTone;
  }
  if (dye.glow > 0) {
    const shimmer = 0.5 + 0.5 * Math.sin(snakeS * 0.06 - i * 0.35);
    return mixed(darkTone, mixed(tone, 0xffffffff, 0.24), 0.35 + 0.65 * shimmer);
  }
  return tone;
}

function drawColoredBody(
  pen: Pencil,
  k: Snake,
  r: number,
  pts: readonly Projected[],
  tone: Color,
  dye: DyedSnakes,
  opts: DrawOptions,
): void {
  drawGlowOrShadow(pen, pts, tone, dye, opts.much);
  if (k.wings && (pts[4]?.z ?? 0) > 10 && (dye.shadow & 255) > 0) {
    drawWingShadow(pen, k, r, pts, dye, opts.much);
  }
  const darkTone = mixed(tone, 0x101018ff, 0.3);
  const thickMul = dye.folds > 0 ? 1.08 : 1;
  for (let i = JOINTS - 2; i >= 0; i -= 1) {
    const a = pts[i + 1];
    const b = pts[i];
    if (a === undefined || b === undefined || (!a.mine && !b.mine)) continue;
    const scale = (a.scale + b.scale) / 2;
    const baseThick = ((thicknessAt(i, r) + thicknessAt(i + 1, r)) / 2) * scale;
    const drawnInk = seen(segmentInk(i, k.s, tone, darkTone, dye), opts.much);
    pen.beam(a.pt, b.pt, {
      ink: drawnInk,
      until: drawnInk,
      thick: baseThick * thickMul,
      deep: dye.round,
    });
  }
  if (k.wings) drawWings(pen, k, r, pts, dye, opts);
  drawHeadDetails(pen, k, r, pts, dye, opts);
}

function drawHeadDetails(
  pen: Pencil,
  k: Snake,
  r: number,
  pts: readonly Projected[],
  dye: DyedSnakes | undefined,
  opts: DrawOptions,
): void {
  const nose = pts[0];
  const neck = pts[1];
  if (nose === undefined || neck === undefined || !nose.mine) return;
  const dx = nose.pt[0] - neck.pt[0];
  const dy = nose.pt[1] - neck.pt[1];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const sc = nose.scale * (r / 5);

  if (k.tongue > 0.02) {
    const reach = Math.sin(Math.min(1, k.tongue) * Math.PI) * 10 * sc;
    const tip: Point = [
      nose.pt[0] + ux * (r * nose.scale + reach),
      nose.pt[1] + uy * (r * nose.scale + reach),
    ];
    const stem: Point = [
      nose.pt[0] + ux * (r * 0.7 * nose.scale),
      nose.pt[1] + uy * (r * 0.7 * nose.scale),
    ];
    const tongueInk = seen(dye === undefined ? opts.paperInk : 0xf05264ff, opts.much);
    pen.beam(stem, tip, { ink: tongueInk, thick: 1.3 * nose.scale });
    for (const fork of [-1, 1] as const) {
      const prong: Point = [
        tip[0] + (ux * 3.2 - uy * fork * 2.4) * sc,
        tip[1] + (uy * 3.2 + ux * fork * 2.4) * sc,
      ];
      pen.beam(tip, prong, { ink: tongueInk, thick: 1.1 * nose.scale });
    }
  }

  const eyeInk = seen(dye === undefined ? opts.paperGround : dye.eyes, opts.much);
  const pupilInk = seen(dye === undefined ? opts.paperInk : dye.pupil, opts.much);
  for (const side of [-1, 1] as const) {
    const eye: Point = [
      nose.pt[0] - ux * 1.2 * sc - uy * side * 3.3 * sc,
      nose.pt[1] - uy * 1.2 * sc + ux * side * 3.3 * sc,
    ];
    pen.beam(eye, eye, { ink: eyeInk, thick: 3.9 * sc });
    const pupil: Point = [eye[0] + ux * 0.75 * sc, eye[1] + uy * 0.75 * sc];
    pen.beam(pupil, pupil, { ink: pupilInk, thick: 2 * sc });
  }
}

const RIBS = 7;

function wingRibs(
  k: Snake,
  r: number,
  pts: readonly Projected[],
  side: -1 | 1,
  offset: Point,
  scaleOverride?: number,
): readonly (readonly [root: Point, tip: Point])[] {
  const open = k.open;
  const flapA = Math.sin(k.flap);
  const flapB = Math.sin(k.flap - 0.85);
  const out: (readonly [Point, Point])[] = [];

  for (let i = 0; i < RIBS; i += 1) {
    const q = i / (RIBS - 1);
    const jFloat = 3.2 + q * 3.8;
    const jIdx = Math.min(JOINTS - 2, Math.floor(jFloat));
    const jf = jFloat - jIdx;
    const cur = pts[jIdx];
    const nxt = pts[jIdx + 1];
    const prev = pts[Math.max(0, jIdx - 1)];
    if (cur === undefined || nxt === undefined || prev === undefined) continue;
    const sc = scaleOverride ?? cur.scale;
    const rootX = cur.pt[0] * (1 - jf) + nxt.pt[0] * jf + offset[0];
    const rootY = cur.pt[1] * (1 - jf) + nxt.pt[1] * jf + offset[1];
    const tx = prev.pt[0] - nxt.pt[0];
    const ty = prev.pt[1] - nxt.pt[1];
    const tl = Math.hypot(tx, ty) || 1;
    const fx = tx / tl;
    const fy = ty / tl;
    const sx = -fy * side;
    const sy = fx * side;

    const foldedAng = 1.34 + 0.1 * q;
    const spreadAng = -0.24 + 1.38 * q;
    const ang = foldedAng + (spreadAng - foldedAng) * open;
    const flap = (0.14 + 0.58 * (flapA * 0.25 + flapB * 0.75)) * open + cur.bank * side * 0.45;
    const flatCos = Math.max(0.28, Math.cos(flap));
    const baseSpan = r * (4.1 + 9.8 * open) * (1 - 0.48 * q ** 1.3) * sc;
    const dirX = sx * Math.cos(ang) * flatCos - fx * Math.sin(ang);
    const dirY = sy * Math.cos(ang) * flatCos - fy * Math.sin(ang) - Math.sin(flap) * 0.35 * open;
    const shoulder: Point = [rootX + sx * r * 0.48 * open * sc, rootY + sy * r * 0.48 * open * sc];
    const tip: Point = [shoulder[0] + dirX * baseSpan, shoulder[1] + dirY * baseSpan];
    out.push([shoulder, tip]);
  }
  return out;
}

function drawWingShadow(
  pen: Pencil,
  k: Snake,
  r: number,
  pts: readonly Projected[],
  dye: DyedSnakes,
  much: number,
): void {
  const z = pts[4]?.z ?? 0;
  const off: Point = [3 + z * 0.16, 6 + z * 0.22];
  const ink = seen(dye.shadow, (much * 0.65) / (1 + z * 0.003));
  for (const side of [-1, 1] as const) {
    const ribs = wingRibs(k, r, pts, side, off, 1);
    const tips = ribs.map(([, tip]) => tip);
    pen.line(tips, { ink, thick: 0, glow: 14 + z * 0.14, shine: 0.85, covers: 1 });
  }
}

function drawWings(
  pen: Pencil,
  k: Snake,
  r: number,
  pts: readonly Projected[],
  dye: DyedSnakes | undefined,
  opts: DrawOptions,
): void {
  const shoulder = pts[4];
  if (shoulder === undefined || !shoulder.mine) return;
  for (const side of [-1, 1] as const) {
    const ribs = wingRibs(k, r, pts, side, [0, 0]);
    if (ribs.length < 2) continue;
    if (dye !== undefined) {
      const roots = ribs.map(([root]) => root);
      const tips = ribs.map(([, tip]) => tip);
      const covers = dye.glow > 0 ? 0.68 : 0.92;
      pen.sheet(roots, tips, {
        ink: seen(dye.wings, opts.much),
        until: seen(dye.wingtips, opts.much),
        covers,
      });
    }
    const ribInk = seen(
      dye === undefined ? opts.paperInk : mixed(dye.wings, 0xffffffff, 0.3),
      opts.much * (dye === undefined ? 0.85 : 0.78),
    );
    for (const [root, tip] of ribs) {
      pen.beam(root, tip, {
        ink: ribInk,
        thick: (dye === undefined ? 1.2 : 1.15) * shoulder.scale,
      });
    }
  }
}

export function drawWorld(pen: Pencil, world: SnakeWorld, opts: DrawOptions): void {
  if (opts.much <= 0 || world.ground === null) return;
  const dye = opts.colors === undefined ? undefined : dyed(opts.colors);
  const cards = world.ground.cards;
  for (const k of world.list) {
    if (k.way.length === 0) continue;
    const projected = projectSnake(k, world.r, cards, opts);
    if (!projected.some((p) => p.mine)) continue;
    if (!isVisibleInViewport(projected, opts.wide, opts.high, k.wings ? 140 : 48)) continue;
    if (dye === undefined) {
      drawBonesSnake(pen, k, world.r, projected, opts);
    } else {
      const tone = dye.tones[k.id % dye.tones.length] ?? 0x7dcfffff;
      drawColoredBody(pen, k, world.r, projected, tone, dye, opts);
    }
  }
}
