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
 * - **A full board can get smaller again.** Only the drawing and what stands beside it
 *   count, and a stroke that makes that smaller is still taken.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { type Hand, Room, type Sent, type Start, type Who } from "@fitzzero/quickdraw-ui/board";
import { boardContract, boardStartSchema } from "@project/shared";
import { qd } from "../../quickdraw.js";
import { createServiceLogger, errorMeta } from "../../utils/logger.js";
import { again, type Row } from "./again.js";
import { Agents } from "./agents.js";
import {
  type Db,
  fitting,
  lettersIn,
  lettersOf,
  MOST_LETTERS,
  MOST_MOVED,
  movedIn,
  newQueue,
} from "./database.js";
import { Listeners, type Patience } from "./listeners.js";
import { Talk } from "./talk.js";

export type { Db };

/** How long things take, in milliseconds. */
export interface Times extends Patience {
  /** A board is stored after so long without a stroke, */
  readonly rest: number;
  /** and at the latest so long after a stroke that isn't stored yet. */
  readonly latest: number;
  /** A board stays open for so long when nobody is there: whoever comes back can still undo. */
  readonly open: number;
  /** An agent is still seen at a board for so long after its last call. */
  readonly visit: number;
  /** It has so long to hear what somebody has told it, before another one that waits is told. */
  readonly hears: number;
}

/** A page at a board: one open tab on one connection, or an agent, which has none. */
interface Page {
  readonly socketId: string | undefined;
  readonly who: Who;
  readonly canDraw: boolean;
}

/** What a stroke came to. */
interface Answer {
  readonly n?: number;
  readonly isTaken?: true;
  readonly wrong: string[];
}

/**
 * So many strokes are known when they come again, also after a restart. quickdraw-ui's own
 * `Start` has the ids of the last 48.
 */
const KNOWN = 400;
/** On a board with so many letters, a stroke that moves something is tried first. */
const LARGE = 100_000;
const FULL = "This board is full. Take something away first, or begin a new one.";
const MOVED =
  "So much has just been moved or renamed on this board that it can't be done again yet. You can still draw, and take things away.";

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
  public readonly agents: Agents;
  /** What people and agents say to each other here, beside the drawing. */
  public readonly talk: Talk;
  private readonly listeners: Listeners;
  private room: Room;
  /** By the name that a page gives itself: its strokes, its hand and its undo go by it. */
  private readonly pages = new Map<string, Page & { readonly hand: Hand }>();
  /** The people who may draw here, as far as the server knows right now. */
  private drawers = new Set<string>();
  private row: Row;
  /** The board as it was written down last, for the row or for a page that came. */
  private written: Start | undefined;
  /** How many letters the drawing and what stands beside it have at most. */
  private letters: number;
  /** The ids of the last strokes, up to the newest one. */
  private drawn: readonly string[];
  /** Since when a stroke waits to be stored. */
  private waiting: number | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** One thing after the other with the row, so an older drawing never comes last. */
  private readonly inOrder = newQueue();
  /** When somebody drew or went last. */
  private used = Date.now();

  constructor(
    private readonly id: string,
    private readonly db: Db,
    private readonly times: Times,
    start: Start,
  ) {
    this.room = new Room(start, Date.now);
    this.row = { n: this.room.n, tree: this.room.tree };
    this.letters = lettersOf(start);
    this.drawn = start.done ?? [];
    this.listeners = new Listeners(times);
    this.talk = new Talk(id, db, {
      room: () => this.room,
      row: () => this.row,
      agents: () => this.agents.here(),
      patience: times.hears,
      heard: () => {
        this.used = Date.now();
        this.listeners.look();
      },
    });
    const board = {
      room: () => this.room,
      hands: () => this.hands(),
      show: (name: string, who: Who, hand: Hand) => {
        this.show(name, { socketId: undefined, who, canDraw: true }, hand);
      },
      goes: (name: string) => this.goes(name),
      take: (sent: Sent, who: Who) => this.take(sent, who),
      mayDraw: (userId: string) => this.drawers.has(userId),
      talk: () => this.talk,
    };
    this.agents = new Agents(board, this.listeners, times.visit);
  }

  /** The whole board. Writing it down costs as much as the board, so that's done once for each stroke. */
  public start(): Start {
    if (this.written?.n !== this.room.n) {
      this.written = fitting({ ...this.room.start(), done: this.drawn });
    }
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
    this.levels(page.who.id, page.canDraw);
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
    this.listeners.moves(name, {});
    hands.push(this.id, { by: page.who, page: name });
  }

  /** Somebody's level on the board has changed. Whoever may not draw any more holds nothing. */
  public allow(userId: string, canDraw: boolean): void {
    this.levels(userId, canDraw);
    for (const [name, page] of this.pages) {
      if (page.who.id !== userId) continue;
      this.pages.set(name, { ...page, canDraw });
      if (!canDraw) this.room.leave(name);
    }
  }

  private levels(userId: string, canDraw: boolean): void {
    if (canDraw) this.drawers.add(userId);
    else this.drawers.delete(userId);
  }

  /** Who may draw here, as the board's row says. Others can too, such as an administrator who is here. */
  public knows(drawers: readonly string[]): void {
    const here = [...this.pages.values()].filter(({ who, canDraw }) => canDraw && !who.isAgent);
    this.drawers = new Set([...drawers, ...here.map(({ who }) => who.id)]);
  }

  /** What a page's hand does. Whoever may only look is seen where they point, and holds nothing. */
  public hand(socketId: string, name: string, hand: Hand): void {
    const page = this.pages.get(name);
    if (page?.socketId !== socketId) return;
    this.show(name, page, page.canDraw ? hand : onlyLooks(hand));
  }

  private show(name: string, page: Page, hand: Hand): void {
    this.pages.set(name, { ...page, hand });
    this.room.hold(hand, page.who, name);
    if (page.who.isAgent !== true) this.listeners.moves(name, hand);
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
    const moves = sent.changes.some((one) => one.do === "rename" || one.do === "move");
    if (this.isFull(sent, who, moves)) return { wrong: [FULL] };
    if (moves && movedIn(this.room) > MOST_MOVED) return { wrong: [MOVED] };
    const before = this.room.n;
    const { stroke, isTaken, wrong } = this.room.take(sent, who);
    if (stroke !== undefined && stroke.n > before) {
      strokes.push(this.id, stroke);
      this.letters += JSON.stringify(stroke).length;
      this.drawn = [...this.drawn, stroke.id].slice(-KNOWN);
      this.talk.follow(before);
      this.used = Date.now();
      if (who.isAgent !== true) this.listeners.rests(stroke.page);
      this.soon();
    }
    return {
      ...(stroke !== undefined && { n: stroke.n }),
      ...(isTaken === true && { isTaken }),
      wrong: [...wrong],
    };
  }

  /**
   * Whether there's no room for a stroke. One that makes a full board smaller always has it, and so
   * has one that comes a second time. What a stroke makes of the board is known once it's drawn, so
   * that's tried first, on another one. That takes a while, but only on a board that is nearly full,
   * or on a large one when something gets another address: many remarks and arrows can have that in them.
   */
  private isFull(sent: Sent, who: Who, moves: boolean): boolean {
    const adds = JSON.stringify(sent).length;
    const isLarge = moves && this.letters > LARGE;
    if (!isLarge && this.letters + adds <= MOST_LETTERS) return false;
    this.letters = lettersIn(this.room);
    if (!isLarge && this.letters + adds <= MOST_LETTERS) return false;
    if (this.drawn.includes(sent.id)) return false;
    const tried = new Room(this.room.start(), Date.now);
    const { stroke } = tried.take(sent, who);
    if (stroke === undefined) return false;
    const then = lettersIn(tried);
    if (then > MOST_LETTERS && then > this.letters) return true;
    this.letters = then;
    return false;
  }

  /** Stores the board after a moment of rest, but doesn't wait for one forever. */
  private soon(rest = this.times.rest): void {
    clearTimeout(this.timer);
    this.waiting ??= Date.now();
    const left = this.waiting + this.times.latest - Date.now();
    this.timer = setTimeout(() => void this.store(), Math.max(0, Math.min(rest, left)));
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

  /** Takes over what another server has written meanwhile, if there is one. */
  public async look(): Promise<void> {
    await this.inOrder(async () => {
      const row = await this.db.board.findUnique({ where: { id: this.id }, select: { n: true } });
      if (row !== null && row.n !== this.row.n) await this.catchUp();
    });
    await this.talk.look();
  }

  private async write(): Promise<void> {
    this.waiting = undefined;
    const { n, text: drawing, ...others } = this.start();
    const { tree } = this.room;
    if (n === this.row.n) {
      await this.talk.store();
      return;
    }
    const beside = JSON.stringify(others);
    this.letters = lettersOf(this.start());
    const { count } = await qd.run(
      () =>
        this.db.board.updateMany({
          where: { id: this.id, n: this.row.n },
          data: { n, drawing, beside },
        }),
      { detached: true },
    );
    if (count > 0) {
      this.row = { n, tree };
      await this.talk.store();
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
      this.row = { n: this.room.n, tree: this.room.tree };
      return;
    }
    logger.warn("Another server has this board open too", { board: this.id });
    const { room, row, lost } = again(this.room, this.row, start);
    for (const one of lost) {
      logger.warn("A stroke got lost between two servers", { board: this.id, ...one });
    }
    [this.room, this.row] = [room, row];
    this.drawn = [...(start.done ?? []), ...room.since(start.n).map(({ stroke }) => stroke.id)];
    this.letters = lettersIn(room);
    this.written = undefined;
    strokes.push(this.id, this.start());
    await this.talk.load();
    this.listeners.look();
  }

  /** Whether nobody has been here for a while, and the row has everything. */
  public isOver(): boolean {
    const isKept = this.room.n === this.row.n && this.talk.isStored;
    return this.pages.size === 0 && isKept && Date.now() - this.used > this.times.open;
  }
}
