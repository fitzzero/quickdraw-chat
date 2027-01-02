/**
 * One board while it's open. quickdraw-ui's `Room` knows the drawing, the
 * order of its strokes and who has which box in hand, and `drawing.ts` how large
 * all of it can get. This adds the database, and which pages are there.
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
 * - **What a newer server has written, this one leaves alone.** It can't read all of
 *   that, and would store the board without it. So it lets go of the board: it never
 *   writes the row again, and draws nothing there any more. Its pages stay. They keep
 *   what they haven't sent, and the newer server gives them all of the board.
 * - **After a rest, it looks at the row before it draws.** Otherwise it would take strokes
 *   for up to five seconds, and only find out as it stores them that a newer server has
 *   the board. Then all of these would be lost.
 * - **It only makes room for others once nobody is there.** A page whose line has broken still
 *   is, for as long as a board stays open without anybody. A page that closes says so.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  type Answer,
  type Hand,
  isNewer,
  type Newer,
  type Room,
  type Sent,
  type Start,
  type Who,
} from "@fitzzero/quickdraw-ui/board";
import { boardContract } from "@project/shared";
import { qd } from "../../quickdraw.js";
import { createServiceLogger } from "../../utils/logger.js";
import { Agents } from "./agents.js";
import { type Db, NEWER, newQueue, readBoard, type Row, waitForNewer } from "./database.js";
import type { Drawing } from "./drawing.js";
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
  /**
   * Whoever a board was opened for has so long to come in, before it can make room for others. So has
   * whoever loads their page again, because that one closes first.
   */
  readonly comes: number;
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

/** A board remembers so many pages at most whose line has broken. */
const MOST_AWAY = 1_000;

const logger = createServiceLogger("boardService");
const strokes = qd.stream(boardContract, "strokes");
const hands = qd.stream(boardContract, "hands");

/** What the hand of somebody shows who may only look: where they are and from which side they look, and nothing they do. */
function onlyLooks({ at, on, box, turn, does }: Hand): Hand {
  return {
    ...(at !== undefined && { at }),
    ...(on !== undefined && { on }),
    ...(box !== undefined && { box }),
    ...(turn !== undefined && { turn }),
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
  /** A newer server has the board. Then nothing is drawn or said here, until that one comes. */
  public isLetGo = false;
  public readonly agents: Agents;
  /** What people and agents say to each other here, beside the drawing. */
  public readonly talk: Talk;
  private readonly listeners: Listeners;
  /** By the name that a page gives itself: its strokes, its hand and its undo go by it. */
  private readonly pages = new Map<string, Page & { readonly hand: Hand }>();
  /** The pages that were here until their line broke, and when it did. They can come back. */
  private readonly away = new Map<string, number>();
  /** The people who may draw here, as far as the server knows right now. */
  private drawers = new Set<string>();
  /** What the row has. */
  private row: Row;
  /** Since when a stroke waits to be stored. */
  private waiting: number | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** One thing after the other with the row, so an older drawing never comes last. */
  private readonly inOrder = newQueue();
  /** It looks at the row right now, and whoever draws waits for that. */
  private looking: Promise<void> | undefined;
  /** When somebody drew or went last. */
  public used = Date.now();
  /** When somebody was about to come last. */
  private awaited = Date.now();

  constructor(
    private readonly id: string,
    private readonly db: Db,
    private readonly times: Times,
    private readonly drawing: Drawing,
    /** Who was here last, by their id. At first, that's whoever has opened the board. */
    private last: string,
  ) {
    this.row = { n: this.room.n, tree: this.room.tree };
    this.listeners = new Listeners(times);
    this.talk = new Talk(id, db, {
      room: () => this.room,
      row: () => this.row,
      agents: () => this.agents.here(),
      patience: times.hears,
      refuseMore: (by) => {
        drawing.refuseWord(by);
      },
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
    drawing.threads = () => this.talk.weight;
    const { wrong } = this.room;
    if (wrong.length > 0) {
      const about = { board: id, lines: wrong.length, first: wrong.slice(0, 5) };
      logger.warn("Something on a board can't be read. It stays in the row as it was", about);
    }
    if (!drawing.isKnown) this.letGo();
  }

  private get room(): Room {
    return this.drawing.room;
  }

  /** The whole board. */
  public start(): Start {
    return this.drawing.down().start;
  }

  /** What it takes in memory, and whose that is. A board belongs to whoever of those who are here has come first. */
  public get shares(): ReturnType<Drawing["sharesFor"]> {
    const [first] = this.pages.values();
    return this.drawing.sharesFor(first?.who.id ?? this.last);
  }

  /** Refuses whatever somebody would do here once a newer server has the board. */
  public hasToBeOurs(): void {
    if (this.isLetGo) waitForNewer();
  }

  /** What a page hears first: the whole board, or that a newer server has it. */
  public first(): Start | Newer {
    return this.isLetGo ? NEWER : this.start();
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
    this.away.delete(name);
    this.levels(page.who.id, page.canDraw);
    this.show(name, page, { does: "looks" });
  }

  /**
   * A connection ends, or loses its rights. The board is stored when nobody is left. A page whose line
   * has only broken (`isBroken`) can come back.
   */
  public async leave(socketId: string, isBroken: boolean): Promise<void> {
    const name = this.pageOf(socketId);
    if (name !== undefined && isBroken) this.away.set(name, Date.now());
    let tooMany = this.away.size - MOST_AWAY;
    for (const [page, since] of this.away) {
      if (this.isLongAgo(since) || tooMany > 0) this.away.delete(page);
      tooMany -= 1;
    }
    await this.goes(name);
  }

  /** Whether nobody comes back any more who has gone then. */
  private isLongAgo(time: number): boolean {
    return Date.now() - time > this.times.open;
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
    this.last = page.who.id;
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

  /**
   * What a page's hand does. Whoever may only look is seen where they point, and holds nothing. One with
   * nothing in it says that the page closes, so it doesn't come back.
   */
  public hand(socketId: string, name: string, hand: Hand): void {
    const page = this.pages.get(name);
    if (page?.socketId !== socketId) return;
    if (Object.keys(hand).length > 0) {
      this.show(name, page, page.canDraw ? hand : onlyLooks(hand));
      return;
    }
    this.awaited = Date.now();
    void this.goes(name);
  }

  /** The others see of a hand what this version knows of it, and nothing of what is none. */
  private show(name: string, page: Page, sent: Hand): void {
    const hand = this.room.hold(sent, page.who, name);
    if (hand === undefined) return;
    this.pages.set(name, { ...page, hand });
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

  /** What is wrong with a stroke that takes another one back, if this board doesn't know that one. */
  public wrongBack(sent: Sent): string | undefined {
    this.hasToBeOurs();
    return this.drawing.wrongBack(sent);
  }

  private take(sent: Sent, who: Who): Answer {
    this.hasToBeOurs();
    const { n } = this.room;
    const { stroke, ...answer } = this.drawing.take(sent, who);
    if (stroke !== undefined && stroke.n > n) {
      strokes.push(this.id, stroke);
      this.talk.follow(n);
      this.used = Date.now();
      if (who.isAgent !== true) this.listeners.rests(stroke.page);
      this.soon();
    }
    return { n: stroke?.n, ...answer };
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
        logger.error("A board wasn't stored", { board: this.id, error });
        this.soon(this.times.latest);
      }
    });
  }

  /** Takes over what another server has written meanwhile, if there is one. Somebody is about to come. */
  public async look(): Promise<void> {
    this.awaited = Date.now();
    await this.inOrder(() => this.compare());
    if (!this.isLetGo) await this.talk.look();
    // A page can draw a box and say something about it in the same moment. Then the box comes first
    await Promise.allSettled([this.looking]);
  }

  /**
   * Comes before every stroke. Once all is stored, nobody looks at the row any more, and another
   * server can have written it long ago. As long as something isn't stored, this one has looked less
   * than five seconds ago, so it doesn't ask again. All who draw in the same moment wait for the same
   * answer, and so they keep their order.
   */
  public async lookAfterRest(): Promise<void> {
    if (this.room.n === this.row.n) {
      this.looking ??= this.inOrder(() => this.compare()).finally(() => {
        this.looking = undefined;
      });
    }
    await this.looking;
  }

  private async compare(): Promise<void> {
    if (this.isLetGo) return;
    const row = await this.db.board.findUnique({ where: { id: this.id }, select: { n: true } });
    if (row !== null && row.n !== this.row.n) await this.catchUp();
  }

  private async write(): Promise<void> {
    this.waiting = undefined;
    if (this.isLetGo) return;
    const { start, beside } = this.drawing.down();
    const { n, text: drawing } = start;
    const { tree } = this.room;
    if (n === this.row.n) {
      await this.talk.store();
      return;
    }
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
    if (isNewer(start)) {
      this.letGo();
      return;
    }
    logger.warn("Another server has this board open too", { board: this.id });
    const { row, lost } = this.drawing.again(this.row, start);
    for (const one of lost) {
      logger.warn("A stroke got lost between two servers", { board: this.id, ...one });
    }
    this.row = row;
    strokes.push(this.id, this.start());
    await this.talk.load();
    this.listeners.look();
  }

  /**
   * A newer server has written the board. From now on, this one draws nothing on it and never writes
   * it again. The strokes that it hasn't stored yet are lost, since only its log knows them now.
   */
  private letGo(): void {
    this.isLetGo = true;
    clearTimeout(this.timer);
    const lost = this.room.since(this.row.n).map(({ stroke }) => stroke.id);
    logger.warn("A newer server has this board, so this one leaves it alone", {
      board: this.id,
      lost,
    });
    strokes.push(this.id, NEWER);
    this.talk.letGo();
    this.agents.letGo();
  }

  /** Whether nothing of the board is only here. */
  private get isKept(): boolean {
    return this.isLetGo || (this.room.n === this.row.n && this.talk.isStored);
  }

  /** Whether nobody has been here for a while, and nothing of the board is only here. */
  public isOver(): boolean {
    return this.pages.size === 0 && this.isLongAgo(this.used) && this.isKept;
  }

  /** Whether nobody is here: no page, none whose line has just broken, and nobody who is about to come. */
  public isFree(): boolean {
    const isAnybodyAway = [...this.away.values()].some((since) => !this.isLongAgo(since));
    const isAwaited = Date.now() - this.awaited < this.times.comes;
    return this.pages.size === 0 && !isAnybodyAway && !isAwaited;
  }

  /** Whether the board can go right now to make room for others, and nothing gets lost. */
  public canGo(): boolean {
    return this.isFree() && this.isKept;
  }

  /** The board closes, or the server stops. Nothing happens here by itself any more. */
  public stop(): void {
    clearTimeout(this.timer);
    this.agents.stop();
    this.talk.stop();
  }
}
