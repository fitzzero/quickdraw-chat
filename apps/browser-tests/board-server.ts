/** What a test does to the boards of its worker's server, and to one of them without a page: `boards` in fixtures.ts. */

import type { BrowserServer } from "@fitzzero/quickdraw-core/testing/browser";
import { testDb, testPrisma } from "@project/db/testing";
import { agentWith } from "../api/src/__tests__/utils/board-agent.js";
import { addThreads } from "../api/src/__tests__/utils/board-threads.js";
import { newerTakesOver, otherServer } from "../api/src/__tests__/utils/other-server.js";
import { boardKeyFor } from "../api/src/services/board/keys.js";
import { boards, createBoards } from "../api/src/services/board/rooms.js";
import { LEAST } from "../api/src/services/board/weight.js";

/** A change of a drawing. quickdraw-ui has the type, and this package doesn't have quickdraw-ui. */
type Change = Parameters<Awaited<ReturnType<typeof otherServer>>["draw"]>[number];

export class Boards {
  /** The open boards have little memory (`giveRoomFor`). */
  private hasLittle = false;

  constructor(private readonly server: Pick<BrowserServer, "keys" | "start" | "stop" | "url">) {}

  /** From now on and until the next test, only so many small boards have room at a time. Nobody is at one yet. */
  public async giveRoomFor(small: number): Promise<void> {
    await boards().close();
    createBoards(testDb, { memory: small * LEAST, comes: 0 });
    this.hasLittle = true;
  }

  /** Somebody has talked a lot beside the drawing of a board. Seven such threads take more than a small board. */
  public async talked(boardId: string, userId: string, threads: number): Promise<void> {
    await addThreads(boardId, userId, threads);
  }

  /** An agent that works for `userId`, with its tools for boards. */
  public agentOf(userId: string): ReturnType<typeof agentWith> {
    const { jwtSecret } = this.server.keys;
    return agentWith({
      api: () => this.server.url,
      key: () => boardKeyFor(userId, testPrisma, jwtSecret),
    });
  }

  /**
   * The middle of a deploy: a newer server runs beside this one, and has drawn on a board. This one
   * can't read all of that. Once `takesOver` is done, only the newer one is left.
   */
  public async newerDraws(
    board: string,
    ...changes: Change[]
  ): Promise<{ readonly takesOver: () => Promise<void> }> {
    await boards().at(board)?.store();
    const newer = await otherServer(board, { isNewer: true });
    await newer.draw(...changes);
    return {
      takesOver: async () => {
        await this.server.stop();
        await newerTakesOver(board);
        await this.server.start();
      },
    };
  }

  /** The test is done. The next one starts a server whose boards have all of their memory again. */
  public async end(): Promise<void> {
    if (!this.hasLittle) return;
    // The server only closes those that it has started with
    await boards().close();
    await this.server.stop();
  }
}
