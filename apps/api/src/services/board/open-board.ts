/**
 * One board while it's open. quickdraw-ui's `Room` knows the drawing, the
 * order of its strokes and who has which box in hand. This adds what it can't
 * know: the database, the clock, and which pages are there.
 *
 * - **Memory leads and the row follows.** A board is written after a second of
 *   rest, every five seconds while somebody draws, when the last page goes and
 *   when the server stops. So a stroke waits for no write, and a crash costs
 *   five seconds at most.
 * - **Nothing is overwritten unseen.** During a deploy the old server and the
 *   new one can run side by side with the same board open. So a write names the
 *   stroke that the row was at. When the row is at another one by now, the row
 *   counts, and the strokes that only this server has are done again on it. A
 *   board also looks at its row whenever a page comes, since the page may come
 *   from the other server.
 */

import { randomUUID } from "node:crypto";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { change } from "@fitzzero/quickdraw-ui/bones";
import { type Hand, Room, type Sent, type Start, type Who } from "@fitzzero/quickdraw-ui/board";
import { boardContract, boardStartSchema } from "@project/shared";
import type { db as appDb } from "../../db.js";
import { qd } from "../../quickdraw.js";
import { createServiceLogger, errorMeta } from "../../utils/logger.js";
import { again } from "./again.js";
import { answerOf, lookAt } from "./agent.js";

export type Db = typeof appDb;

/** How long things take, in milliseconds. */
export interface Times {
  /** A board is stored after so long without a stroke, */
  readonly rest: number;
  /** and at the latest so long after a stroke that isn't stored yet. */
  readonly latest: number;
  /** A board stays open for so long when nobody is there: whoever comes back can still undo. */
  readonly open: number;
  /** An agent is still seen at a board for so long after its last call. */
  readonly visit: number;
}

/** A page at a board: one open tab on one connection, or an agent, which has none. */
interface Page {
  readonly socketId: string | undefined;
  readonly who: Who;
  readonly canDraw: boolean;
}

/** What an agent reads, and up to which stroke it has seen the board with that. */
interface Seen {
  readonly n: number;
  readonly says: string;
}

/** What a stroke came to. */
interface Answer {
  readonly n?: number;
  readonly isTaken?: true;
  readonly wrong: string[];
}

/**
 * The most letters in a board's row. quickdraw-ui says how big a drawing can
 * get, so this is for the rest, such as remarks. The whole starter in boxes has
 * 25,000.
 */
const MOST_LETTERS = 2_000_000;

/** So many agents of one person are at a board at once. The next one takes the place of the oldest. */
const MOST_AGENTS = 5;

const logger = createServiceLogger("boardService");
const strokes = qd.stream(boardContract, "strokes");
const hands = qd.stream(boardContract, "hands");

/** Reads a board from its row, or answers undefined when it's gone. */
export async function readBoard(db: Db, id: string): Promise<Start | undefined> {
  const row = await db.board.findUnique({
    where: { id },
    select: { n: true, drawing: true, beside: true },
  });
  if (row === null) return undefined;
  const others: unknown = JSON.parse(row.beside);
  return boardStartSchema.parse(
    Object.assign({ beside: {} }, others, { n: row.n, text: row.drawing }),
  );
}

/** What the hand of somebody shows who may only look: where they are, and nothing they do. */
function onlyLooks({ at, box, does }: Hand): Hand {
  return {
    ...(at !== undefined && { at }),
    ...(box !== undefined && { box }),
    ...(does !== undefined && { does: "looks" }),
  };
}

/**
 * Refuses a stroke from a page that the server doesn't know on this
 * connection. It's an error and no answer, so the page keeps its stroke: it
 * enters the board, and sends it again.
 */
export function notEntered(): never {
  throw new QuickdrawError(
    "CONFLICT",
    "This page has to enter the board on this connection first. Then send the stroke again",
  );
}

export class OpenBoard {
  private room: Room;
  /** By the name that a page gives itself: its strokes, its hand and its undo go by it. */
  private readonly pages = new Map<string, Page & { readonly hand: Hand }>();
  /** When each agent will have gone, unless it calls again. The one that called last comes last. */
  private readonly visits = new Map<string, ReturnType<typeof setTimeout>>();
  /** The last stroke that the row has. */
  private kept: number;
  /** The board as it was written down last, for the row or for a page that came. */
  private written: Start | undefined;
  /** How many letters its row has. */
  private size: number;
  /** Since when a stroke waits to be stored. */
  private waiting: number | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** What this server does with the row right now. */
  private busy: Promise<unknown> = Promise.resolve();
  /** When somebody drew or went last. */
  private used = Date.now();

  constructor(
    private readonly id: string,
    private readonly db: Db,
    private readonly times: Times,
    start: Start,
  ) {
    this.room = new Room(start);
    this.kept = start.n;
    this.size = JSON.stringify(start).length;
  }

  /** The whole board. Writing it down costs as much as the board, so that's done once for each stroke. */
  public start(): Start {
    if (this.written?.n !== this.room.n) this.written = this.room.start();
    return this.written;
  }

  /** Everybody's hand, as it was heard of last. */
  public hands(): (Hand & { by: Who; page: string })[] {
    return [...this.pages].map(([page, { who, hand }]) => ({ ...hand, by: who, page }));
  }

  /** A page comes, or comes back on a new connection. */
  public enter(name: string, page: Page & { readonly socketId: string }): void {
    const there = this.pages.get(name);
    if (there !== undefined && there.who.id !== page.who.id) {
      throw new QuickdrawError("CONFLICT", "Somebody else's page at this board has that name");
    }
    // One page for each connection, so nobody can fill the board with hands
    if (there?.socketId !== page.socketId) this.forget(this.pageOf(page.socketId));
    this.show(name, page, { does: "looks" });
  }

  /** A connection ends, or loses its rights. The board is stored when nobody is left. */
  public async leave(socketId: string): Promise<void> {
    await this.goes(this.pageOf(socketId));
  }

  private async goes(name: string | undefined): Promise<void> {
    this.forget(name);
    this.used = Date.now();
    if (this.pages.size === 0) await this.store();
  }

  private pageOf(socketId: string): string | undefined {
    return [...this.pages].find(([, page]) => page.socketId === socketId)?.[0];
  }

  /** A page lets go of what it holds, and the others hear that it has gone. */
  private forget(name = ""): void {
    const page = this.pages.get(name);
    if (page === undefined) return;
    this.pages.delete(name);
    this.room.leave(name);
    hands.push(this.id, { by: page.who, page: name });
  }

  /** An agent calls. The others see it for a while, because it has no connection that ends. */
  private visit(name: string, who: Who, does: Hand["does"]): void {
    const end = (one: string): void => {
      clearTimeout(this.visits.get(one));
      this.visits.delete(one);
    };
    end(name);
    const others = [...this.visits.keys()].filter((one) => this.pages.get(one)?.who.id === who.id);
    // An agent gives itself its name, so nobody can fill the board with hands that way either
    for (const oldest of others.slice(0, Math.max(0, others.length + 1 - MOST_AGENTS))) {
      end(oldest);
      this.forget(oldest);
    }
    const gone = setTimeout(() => {
      end(name);
      void this.goes(name);
    }, this.times.visit);
    this.visits.set(name, gone.unref());
    this.show(name, { socketId: undefined, who, canDraw: true }, { does });
  }

  /** What an agent sees when it looks: all of the board, or one page of its drawing. */
  public read(name: string, who: Who, title: string, page?: string): Seen {
    this.visit(name, who, "looks");
    const others = [...this.pages].flatMap(([other, { hand, who: by }]) =>
      other === name ? [] : [{ ...hand, by }],
    );
    return { n: this.room.n, says: lookAt(this.room, title, others, page) };
  }

  /** Draws what an agent's lines say, on the drawing that it saw at stroke `at`. */
  public say(name: string, who: Who, lines: string, at = this.room.n): Seen {
    this.visit(name, who, "draws");
    const seen = this.room.treeAt(at);
    if (seen === undefined) {
      const why =
        "Nothing was done. Too much has changed since you looked last: read the board again";
      return { n: this.room.n, says: why };
    }
    const { did, wrong } = change(seen, lines);
    const before = this.room.n;
    const answer = this.take(
      { id: randomUUID(), page: name, at, changes: did.map(({ done }) => done) },
      who,
    );
    const [mine] = this.room.since(before);
    const news = this.room.since(at, name).filter(({ stroke }) => stroke.n <= before);
    const says = answerOf(
      mine?.did.map((one) => one.says) ?? [],
      [...wrong.map(({ line, what }) => `line ${String(line)}: ${what}`), ...answer.wrong],
      news,
    );
    return { n: this.room.n, says };
  }

  /** Somebody's level on the board has changed. Whoever may not draw any more holds nothing. */
  public allow(userId: string, canDraw: boolean): void {
    for (const [name, page] of this.pages) {
      if (page.who.id !== userId) continue;
      this.pages.set(name, { ...page, canDraw });
      if (!canDraw) this.room.leave(name);
    }
  }

  /** What a page's hand does. Whoever may only look is seen where they point, and holds nothing. */
  public hand(socketId: string, name: string, hand: Hand): void {
    const page = this.pages.get(name);
    if (page?.socketId !== socketId) return;
    this.show(name, page, page.canDraw ? hand : onlyLooks(hand));
  }

  private show(name: string, page: Page, hand: Hand): void {
    this.pages.set(name, { ...page, hand });
    this.room.hold(hand, page.who, name, Date.now());
    hands.push(this.id, { ...hand, by: page.who, page: name });
  }

  /** Draws a stroke, and everybody hears it. One that was drawn before is only answered again. */
  public draw(socketId: string | undefined, sent: Sent): Answer {
    const page = this.pages.get(sent.page);
    // Its level let this stroke in. If the page may only look, the level has changed meanwhile, and
    // entering again asks for it. An agent's strokes come by `say`, never without a connection
    if (socketId === undefined || page?.socketId !== socketId || !page.canDraw) notEntered();
    return this.take(sent, page.who);
  }

  private take(sent: Sent, who: Who): Answer {
    if (this.size > MOST_LETTERS) return { wrong: ["This board is full. Begin a new one."] };
    const before = this.room.n;
    const { stroke, isTaken, wrong } = this.room.take(sent, who, Date.now());
    if (stroke !== undefined && stroke.n > before) {
      strokes.push(this.id, stroke);
      this.used = Date.now();
      this.soon();
    }
    return {
      ...(stroke !== undefined && { n: stroke.n }),
      ...(isTaken === true && { isTaken }),
      wrong: [...wrong],
    };
  }

  /** Stores the board after a moment of rest, but doesn't wait for one forever. */
  private soon(rest = this.times.rest): void {
    clearTimeout(this.timer);
    this.waiting ??= Date.now();
    const left = this.waiting + this.times.latest - Date.now();
    this.timer = setTimeout(() => void this.store(), Math.max(0, Math.min(rest, left)));
  }

  /** One thing after the other with the row, so an older drawing never comes last. */
  private async inOrder(work: () => Promise<void>): Promise<void> {
    const before = this.busy;
    const mine = (async () => {
      await Promise.allSettled([before]);
      await work();
    })();
    this.busy = mine;
    await mine;
  }

  /** Writes what the row doesn't have yet. */
  public async store(): Promise<void> {
    clearTimeout(this.timer);
    await this.inOrder(async () => {
      try {
        await this.write();
      } catch (error) {
        logger.error("A board wasn't stored", { board: this.id, error: errorMeta(error) });
        this.soon(this.times.latest);
      }
    });
  }

  /** Takes over what another server has written to the row meanwhile, if there is one. */
  public async look(): Promise<void> {
    await this.inOrder(async () => {
      const row = await this.db.board.findUnique({ where: { id: this.id }, select: { n: true } });
      if (row !== null && row.n !== this.kept) await this.catchUp();
    });
  }

  private async write(): Promise<void> {
    this.waiting = undefined;
    const { n, text: drawing, ...others } = this.start();
    if (n === this.kept) return;
    const beside = JSON.stringify(others);
    this.size = drawing.length + beside.length;
    const { count } = await qd.run(
      () =>
        this.db.board.updateMany({
          where: { id: this.id, n: this.kept },
          data: { n, drawing, beside },
        }),
      { detached: true },
    );
    if (count > 0) {
      this.kept = n;
      return;
    }
    await this.catchUp();
    await this.write();
  }

  /**
   * The row isn't as this server left it: another one has written it, or it's
   * gone. The row counts, and what only this server has is done again on it.
   */
  private async catchUp(): Promise<void> {
    const start = await readBoard(this.db, this.id);
    if (start === undefined) {
      this.kept = this.room.n;
      return;
    }
    logger.warn("Another server has this board open too", { board: this.id });
    const { room, lost } = again(this.room, this.kept, start);
    for (const one of lost) {
      logger.warn("A stroke got lost between two servers", { board: this.id, ...one });
    }
    this.room = room;
    this.written = undefined;
    this.kept = start.n;
    strokes.push(this.id, this.start());
  }

  /** Whether nobody has been here for a while, and the row has everything. */
  public isOver(): boolean {
    const isKept = this.room.n === this.kept;
    return this.pages.size === 0 && isKept && Date.now() - this.used > this.times.open;
  }
}
