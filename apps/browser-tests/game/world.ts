/**
 * The world that the worker's server runs, in the place of the one that the app has started with its bots.
 * `playwright.config.ts` starts it with each server.
 */

import { testDb } from "@project/db/testing";
import {
  activeGameRuntime,
  createGameRuntime,
  type GameRuntime,
  type GameRuntimeOptions,
} from "../../api/src/services/game/runtime.js";

/** A world without bots: nothing moves in it that a test didn't ask for. */
const QUIET_WORLD: GameRuntimeOptions = { simSeed: 42, tunables: { npcCount: 0 } };

/** Starts another world in the place of the one that runs. */
export function startWorld(options: GameRuntimeOptions = QUIET_WORLD): GameRuntime {
  stopWorld();
  const game = createGameRuntime(testDb, options);
  game.loop.start();
  return game;
}

export function stopWorld(): void {
  activeGameRuntime()?.loop.stop();
}
