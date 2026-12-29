/**
 * How much of the server's memory the open boards have. All of them together have so much room
 * (`size.ts` counts it), and those of one person a part of that. When there's none left, a board
 * goes that nobody needs right now, the one first that nobody has touched for longest. Then the
 * others let go of their last strokes. And when that isn't enough, whoever wants to open one more
 * hears that they have to wait.
 */

import { getHeapStatistics } from "node:v8";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { newQueue } from "./database.js";
import type { OpenBoard } from "./open-board.js";

/** So much is for open boards, in bytes: a third of what Node lets the server have. */
export const memoryForBoards = (): number => getHeapStatistics().heap_size_limit / 3;

/** The open boards of one person have a part of the room, and so do the last strokes of one board. */
const PART = 1 / 4;
const [YOURS, ALL] = [
  "The boards that you have open are as large as those of one person can be. Close one of them first, or wait a few minutes.",
  "So many boards are open right now that the server has no room for another one. That can take a few minutes.",
];

/** The room for open boards, and who gets it. */
export class Space {
  /** One board after the other, so two that open at once can't both have the last room. */
  private readonly inOrder = newQueue();

  constructor(
    private readonly room: number,
    private readonly open: Map<string, OpenBoard>,
  ) {}

  /** Opens one more board for somebody, or says why there's no room for it. */
  public give(by: string | undefined, read: () => Promise<OpenBoard>): Promise<OpenBoard> {
    return this.inOrder(async () => {
      const board = await read();
      try {
        if (by !== undefined) {
          await this.makeRoom(board, () => this.all().filter((one) => one.isOf(by)), PART, YOURS);
        }
        await this.makeRoom(board, () => this.all(), 1, ALL);
      } catch (error) {
        board.stop();
        throw error;
      }
      this.open.set(board.id, board);
      return board;
    });
  }

  /** The open boards, the one first that nobody has touched for longest. */
  private all(): OpenBoard[] {
    return [...this.open.values()].sort((one, other) => one.untouched - other.untouched);
  }

  /** Whether the last strokes of a board are too much: for any board, or as long as so many others are open. */
  public isTooMuch(bytes: number): boolean {
    if (bytes > PART * this.room) return true;
    const weight = (): number => this.all().reduce((sum, one) => sum + one.weight, 0);
    return bytes > this.room / Math.max(1, this.open.size) && weight() > this.room;
  }

  /**
   * Makes room for one more board among these, which have a part of all the room. Throws when
   * that can't be done. A board by itself always has room.
   */
  private async makeRoom(
    board: OpenBoard,
    others: () => OpenBoard[],
    part: number,
    why: string,
  ): Promise<void> {
    const isRoom = (): boolean => {
      const all = others();
      const weight = all.reduce((sum, one) => sum + one.weight, board.weight);
      return all.length === 0 || weight <= part * this.room;
    };
    for (const one of others()) {
      if (isRoom()) return;
      if (one.isSpare && (await one.close())) this.open.delete(one.id);
    }
    for (const one of others()) {
      if (isRoom()) return;
      await one.lighten();
    }
    if (!isRoom()) throw new QuickdrawError("RATE_LIMITED", why);
  }
}
