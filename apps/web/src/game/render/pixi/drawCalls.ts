/**
 * Counts a frame's draw calls on WebGL by wrapping the context's draw
 * functions: the gate reads them (`RendererStats.drawCalls`). WebGPU
 * exposes no cheap equivalent, so there the count is null and the gate
 * reads frame time and long tasks alone.
 */

import { RendererType, type Renderer, type WebGLRenderer } from "pixi.js";
import type { RenderBackend } from "../renderer";

export interface DrawCallCounter {
  readonly backend: RenderBackend | null;
  /** A frame starts. */
  begin(): void;
  /** A frame ended: its draw calls, or null where they are not counted. */
  end(): number | null;
}

const DRAW_FUNCTIONS = [
  "drawElements",
  "drawArrays",
  "drawElementsInstanced",
  "drawArraysInstanced",
] as const;

type DrawFunction = (typeof DRAW_FUNCTIONS)[number];

/** The context's draw functions, by name: a WebGL 1 context has no instanced ones. */
type DrawContext = Partial<Record<DrawFunction, unknown>>;

/** The renderers' ids: `renderer.type` is a plain number. */
const WEBGL: number = RendererType.WEBGL;
const WEBGPU: number = RendererType.WEBGPU;

export function installDrawCallCounter(renderer: Renderer): DrawCallCounter {
  if (renderer.type === WEBGPU) {
    return { backend: "webgpu", begin: () => undefined, end: () => null };
  }
  if (!isWebGL(renderer)) {
    return { backend: null, begin: () => undefined, end: () => null };
  }
  const gl: DrawContext = renderer.gl;
  const counter = { count: 0 };
  for (const name of DRAW_FUNCTIONS) wrapDraw(gl, name, counter);
  return {
    backend: "webgl",
    begin: () => {
      counter.count = 0;
    },
    end: () => counter.count,
  };
}

/** Pixi's WebGL renderer, told by its id. */
function isWebGL(renderer: Renderer): renderer is WebGLRenderer {
  return renderer.type === WEBGL;
}

/** Counts each call of the context's `name` draw function in `counter`. */
function wrapDraw(gl: DrawContext, name: DrawFunction, counter: { count: number }): void {
  const draw = gl[name];
  if (!isFunction(draw)) return;
  gl[name] = (...args: unknown[]): unknown => {
    counter.count += 1;
    return draw.apply(gl, args);
  };
}

/** A function the context has: one it lacks stays unwrapped. */
function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
  return typeof value === "function";
}
