// Pulls an A* cell path into open space, resamples it at even 4 px steps, smooths corners, and adds gentle lateral S-waves
// scaled by local clearance.
import type { Ground } from "./ground";

export const STEP = 4;

export interface HeadHeading {
  readonly x: number;
  readonly y: number;
  readonly dx: number;
  readonly dy: number;
}

function pullCells(
  G: Ground,
  cells: readonly number[],
  head: HeadHeading | null,
): [number[], number[], boolean[]] {
  const { c, n, w } = G;
  const px = cells.map((q) => (((q % n) % w) + 0.5) * c);
  const py = cells.map((q) => (Math.floor((q % n) / w) + 0.5) * c);
  const top = cells.map((q) => q >= n);
  if (head !== null && px.length > 0) {
    px[0] = head.x;
    py[0] = head.y;
    if (px.length > 3) {
      px[1] = head.x + head.dx * c * 1.3;
      py[1] = head.y + head.dy * c * 1.3;
    }
  }
  const minRoom = G.r + 1.5;
  const start = head === null ? 1 : 2;
  for (let pass = 0; pass < 26; pass += 1) {
    for (let i = start; i < px.length - 1; i += 1) {
      const xi = px[i] ?? 0;
      const yi = py[i] ?? 0;
      const ti = top[i] ?? false;
      const nx = xi + (((px[i - 1] ?? xi) + (px[i + 1] ?? xi)) / 2 - xi) * 0.55;
      const ny = yi + (((py[i - 1] ?? yi) + (py[i + 1] ?? yi)) / 2 - yi) * 0.55;
      if (G.room(nx, ny, ti) > Math.min(minRoom, G.room(xi, yi, ti) - 0.2)) {
        px[i] = nx;
        py[i] = ny;
      }
    }
  }
  return [px, py, top];
}

function resampleCells(
  px: readonly number[],
  py: readonly number[],
  top: readonly boolean[],
): [number[], number[], boolean[]] {
  const X: number[] = [];
  const Y: number[] = [];
  const T: boolean[] = [];
  let left = 0;
  for (let i = 0; i < px.length - 1; i += 1) {
    const x0 = px[i] ?? 0;
    const y0 = py[i] ?? 0;
    const dx = (px[i + 1] ?? x0) - x0;
    const dy = (py[i + 1] ?? y0) - y0;
    const l = Math.hypot(dx, dy) || 1e-3;
    let d = left;
    while (d < l) {
      X.push(x0 + (dx * d) / l);
      Y.push(y0 + (dy * d) / l);
      T.push((d / l > 0.5 ? top[i + 1] : top[i]) ?? false);
      d += STEP;
    }
    left = d - l;
  }
  return [X, Y, T];
}

function smoothTrack(X: number[], Y: number[]): void {
  for (let pass = 0; pass < 10; pass += 1) {
    for (let i = 2; i < X.length - 2; i += 1) {
      const xi = X[i] ?? 0;
      const yi = Y[i] ?? 0;
      const avgX = ((X[i - 2] ?? xi) + (X[i - 1] ?? xi) + (X[i + 1] ?? xi) + (X[i + 2] ?? xi)) / 4;
      const avgY = ((Y[i - 2] ?? yi) + (Y[i - 1] ?? yi) + (Y[i + 1] ?? yi) + (Y[i + 2] ?? yi)) / 4;
      X[i] = xi + (avgX - xi) * 0.5;
      Y[i] = yi + (avgY - yi) * 0.5;
    }
  }
}

export function windCurve(
  G: Ground,
  cells: readonly number[],
  head: HeadHeading | null,
  swing: number,
  phase: number,
): [number[], number[], boolean[]] {
  const [px, py, top] = pullCells(G, cells, head);
  const [X, Y, T] = resampleCells(px, py, top);
  smoothTrack(X, Y);
  const ox = [...X];
  const oy = [...Y];
  const room = X.map((x, i) => G.room(x, Y[i] ?? 0, T[i] ?? false));
  for (let pass = 0; pass < 3; pass += 1) {
    for (let i = 1; i < room.length - 1; i += 1) {
      room[i] = Math.min(room[i] ?? 0, ((room[i - 1] ?? 0) + (room[i + 1] ?? 0)) / 2 + 0.5);
    }
  }
  const n = X.length;
  for (let i = 1; i < n - 1; i += 1) {
    const tx = (ox[i + 1] ?? 0) - (ox[i - 1] ?? 0);
    const ty = (oy[i + 1] ?? 0) - (oy[i - 1] ?? 0);
    const l = Math.hypot(tx, ty) || 1;
    const ease = Math.min(1, i / 10, (n - 1 - i) / 6);
    const amp = Math.max(0, Math.min(swing, (room[i] ?? 0) - (G.r + 1.5))) * ease;
    const wave = amp * Math.sin(phase + (i * STEP) / (Math.max(1, swing) * 1.75));
    X[i] = (X[i] ?? 0) + (-ty / l) * wave;
    Y[i] = (Y[i] ?? 0) + (tx / l) * wave;
  }
  return [X, Y, T];
}
