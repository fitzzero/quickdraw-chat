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
 * - **A board can always be emptied.** Only the drawing and what stands beside it count
 *   when it's full, and then a stroke that makes it smaller is still taken. Its last
 *   strokes are let go before they take too much of the server's memory (`size.ts`).
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { type Hand, Room, type Sent, type Start, type Who } from "@fitzzero/quickdraw-ui/board";
import { createServiceLogger, errorMeta } from "../../utils/logger.js";
import { again } from "./again.js";
import { Agents } from "./agents.js";
import { type Db, newQueue, readBoard, writeBoard } from "./database.js";
import { Listeners, type Patience } from "./listeners.js";
import { fitting, lettersIn, lettersOf, MOST_LETTERS, weightOf, weightsSince } from "./size.js";
import { hands, strokes } from "./streams.js";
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
  /** Whoever has just gone may come back: for so long, nobody else gets the board's place. */
  readonly spare: number;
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

/** What the server has to say about its open boards. */
export interface House {
  /** Who has asked for this board. */
  readonly by?: string | undefined;
  /** Whether strokes that take so many bytes are too much for one board. */
  readonly isTooMuch: (bytes: number) => boolean;
}

/** A stroke that comes again is known among so many. quickdraw-ui's room keeps as many. */
const KNOWN = 400;

const FULL = "This board is full. Take something away first, or begin a new one.";

const logger = createServiceLogger("boardService");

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
  /** The last stroke that the row has. */
  private kept: number;
  /** The board as it was written down last, for the row or for a page that came. */
  private written: Start | undefined;
  /** How many letters the drawing and what stands beside it have at most. */
  private letters: number;
  /** How many bytes the board takes, */
  private bytes: number;
  /** and each of its last strokes. */
  private strokeBytes: number[] = [];
  /** The ids of the last strokes, up to the newest one. By that, one that comes again is known. */
  private drawn: readonly string[];
  /** Since when a stroke waits to be stored. */
  private waiting: number | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** One thing after the other with the row, so an older drawing never comes last. */
  private readonly inOrder = newQueue();
  /** When somebody did something here last. */
  private used = Date.now();
  /** Who has asked for it, or has been here last. */
  private last: string | undefined;

  private constructor(
    public readonly id: string,
    private readonly db: Db,
    private readonly times: Times,
    start: Start,
    private readonly house: House,
  ) {
    this.room = new Room(start);
    this.kept = start.n;
    this.last = house.by;
    this.drawn = start.done ?? [];
    this.letters = lettersOf(start);
    this.bytes = weightOf(this.room, this.letters);
    this.listeners = new Listeners(times);
    this.talk = new Talk(id, db, {
      room: () => this.room,
      kept: () => this.kept,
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
      talk: () => this.talk,
    };
    this.agents = new Agents(board, this.listeners, times.visit);
  }

  /** Opens the board that is in this row, or answers undefined when it's gone. */
  public static async read(
    id: string,
    db: Db,
    times: Times,
    house: House,
  ): Promise<OpenBoard | undefined> {
    const start = await readBoard(db, id);
    if (start === undefined) return undefined;
    const board = new OpenBoard(id, db, times, start, house);
    await board.talk.load();
    return board;
  }

  /** The whole board. Writing it down costs as much as the board, so that's done once for each stroke. */
  public start(): Start {
    if (this.written?.n !== this.room.n) this.written = fitting(this.room.start());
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
    if (name !== undefined) this.last = this.pages.get(name)?.who.id ?? this.last;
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
    // Somebody who left with a field open has a hand that says the same again and again
    const before = JSON.stringify(this.pages.get(name)?.hand);
    if (page.who.isAgent === true || JSON.stringify(hand) !== before) this.touch();
    this.pages.set(name, { ...page, hand });
    this.room.hold(hand, page.who, name, Date.now());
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
    if (this.isFull(sent, who)) return { wrong: [FULL] };
    const before = this.room.n;
    const { stroke, isTaken, wrong } = this.room.take(sent, who, Date.now());
    if (stroke !== undefined && stroke.n > before) {
      strokes.push(this.id, stroke);
      this.talk.follow(before);
      this.used = Date.now();
      if (who.isAgent !== true) this.listeners.rests(stroke.page);
      this.letters += JSON.stringify(stroke).length;
      this.drawn = [...this.drawn, stroke.id].slice(-KNOWN);
      this.soon(this.weighs(weightsSince(this.room, before)) ? 0 : undefined);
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
   * that's tried first, on another one. That takes a while, but only on a board that is nearly full.
   */
  private isFull(sent: Sent, who: Who): boolean {
    const adds = JSON.stringify(sent).length;
    if (this.letters + adds <= MOST_LETTERS) return false;
    this.letters = lettersIn(this.room);
    if (this.letters + adds <= MOST_LETTERS) return false;
    if (this.room.since(0).some(({ stroke }) => stroke.id === sent.id)) return false;
    const tried = new Room(this.room.start());
    const { stroke } = tried.take(sent, who, Date.now());
    if (stroke === undefined || stroke.n <= this.room.n) return false;
    const then = lettersIn(tried);
    return then > MOST_LETTERS && then > this.letters;
  }

  /** Counts what the newest strokes take, and says whether all that the board has are too much. */
  private weighs(newest: readonly number[]): boolean {
    // The room lets go of its oldest strokes by itself, when there are many
    this.strokeBytes = [...this.strokeBytes, ...newest].slice(-this.room.since(0).length);
    return this.house.isTooMuch(this.pastWeight);
  }

  private get pastWeight(): number {
    return this.strokeBytes.reduce((sum, one) => sum + one, 0);
  }

  /** How many bytes this board takes in the server's memory, with what is said here. */
  public get weight(): number {
    return this.bytes + this.pastWeight + this.talk.weight;
  }

  /**
   * Lets go of the strokes that the room knows, once the row has all of them. The board is as it
   * would be after a restart: an agent can't take them back any more, and one that has missed
   * them reads the board again. A page has its own undo.
   */
  public async lighten(): Promise<void> {
    await this.store();
    this.beginAnew();
  }

  private beginAnew(): void {
    if (this.room.n !== this.kept || this.strokeBytes.length === 0) return;
    // A row has only the ids of the last few dozen strokes, and here nobody has to forget the others
    this.room = new Room({ ...this.start(), done: this.drawn });
    this.written = undefined;
    this.strokeBytes = [];
    for (const [name, { who, canDraw, hand }] of this.pages) {
      if (canDraw) this.room.hold(hand, who, name, Date.now());
    }
    // The pages have to know that a new run has begun, as after a restart
    strokes.push(this.id, this.start());
    this.listeners.look();
  }

  /** Whether this person is here, or was here last. */
  public isOf(userId: string): boolean {
    if (this.pages.size === 0) return this.last === userId;
    return [...this.pages.values()].some(({ who }) => who.id === userId);
  }

  /** Since when nobody has touched the board. */
  public get untouched(): number {
    return this.used;
  }

  /** Whether another board can have its place: nobody is here, or nobody has done anything for long. */
  public get isSpare(): boolean {
    const { spare, open } = this.times;
    return Date.now() - this.used > (this.pages.size === 0 ? spare : open);
  }

  /** Somebody comes in a moment. */
  public touch(): void {
    this.used = Date.now();
  }

  /**
   * Stores the board, and leaves it if that worked and nobody has come meanwhile. A page that is
   * still open enters again with its next stroke.
   */
  public async close(): Promise<boolean> {
    await this.store();
    if (!this.isSpare || !this.isStored) return false;
    for (const name of [...this.pages.keys()]) this.forget(name);
    this.stop();
    return true;
  }

  /** Nothing happens here any more by itself. */
  public stop(): void {
    clearTimeout(this.timer);
    this.agents.stop();
    this.talk.stop();
  }

  /** Whether the row has everything. */
  private get isStored(): boolean {
    return this.room.n === this.kept && this.talk.isStored;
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
      if (row !== null && row.n !== this.kept) await this.catchUp();
    });
    await this.talk.look();
  }

  private async write(): Promise<void> {
    this.waiting = undefined;
    const start = this.start();
    const { n } = start;
    if (n === this.kept) {
      await this.talk.store();
      return;
    }
    this.letters = lettersOf(start);
    this.bytes = weightOf(this.room, this.letters);
    if (await writeBoard(this.db, this.id, this.kept, start)) {
      this.kept = n;
      await this.talk.store();
      if (this.house.isTooMuch(this.pastWeight)) this.beginAnew();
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
    this.strokeBytes = weightsSince(room, 0);
    this.drawn = room.start().done ?? [];
    this.written = undefined;
    this.kept = start.n;
    strokes.push(this.id, this.start());
    await this.talk.load();
    this.listeners.look();
  }

  /** Whether nobody has been here for a while, and the row has everything. */
  public isOver(): boolean {
    return this.pages.size === 0 && this.isStored && Date.now() - this.used > this.times.open;
  }
}
