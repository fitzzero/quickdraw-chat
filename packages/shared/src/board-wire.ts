/**
 * A page's line to a board, on the typed client. quickdraw-ui's board hears and
 * says everything through it, and never asks how. It knows no browser, so the
 * API's tests have pages at a board with it, too.
 *
 * On every connection the page enters the board first, then follows it, and only
 * then the line is up. The order matters: the page may come from another server,
 * with strokes that this one hasn't seen yet. Entering makes it look, or the page
 * would believe that the board went back, and leave out what it hadn't sent.
 *
 * When the server has no room, for the board or for a stroke, the page keeps what it
 * has and asks again, each time after a longer while. For a stroke it stays at the
 * board meanwhile, so it still hears the others, and nothing is sent to it anew. When only
 * too much of the same person's waits already, it does the same, but tells nobody.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  callData,
  type CallRequest,
  channelOf,
  holdStream,
  liveStoreOf,
  onEvent,
  type QuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import type {
  Answer,
  Hand,
  Newer,
  Sent,
  Start,
  Stroke,
  Talk,
  Who,
  Wire,
} from "@fitzzero/quickdraw-ui/board";
import { TalkWire, type ThreadNews } from "./board-talk-wire.js";
import { boardContract, isNoRoom, isOnlyYours, tooLong } from "./contracts/board.js";

/** Whether the line is up, and whether one may draw. */
export interface Line {
  readonly isUp: boolean;
  readonly canDraw: boolean;
}

/** The hand of a page at the board. One with nothing but these two has gone. */
export type PageHand = Hand & { readonly by: Who; readonly page: string };

interface Options {
  /** The board's id. */
  readonly id: string;
  /** A new one each time that the page is loaded. No two pages at a board may have the same. */
  readonly page: string;
  /** The board isn't there for this person, or not any more. Nothing comes after that. */
  readonly onRefused: (why: QuickdrawError) => void;
  /** The server has no room for the board or for a stroke, so the page waits, or doesn't any more. It goes on by itself. */
  readonly onWaits?: (isWaiting: boolean) => void;
  /** So long it waits then before it asks again, in milliseconds: at first, and each time after that. */
  readonly waits?: readonly [number, ...number[]];
}

/** After these the server means it. After any other error a stroke may have been drawn, or may be yet. */
const FINAL: ReadonlySet<string> = new Set([
  "FORBIDDEN",
  "NOT_FOUND",
  "UNAUTHENTICATED",
  "VALIDATION",
]);
const isFinal = (error: unknown): error is QuickdrawError =>
  error instanceof QuickdrawError && FINAL.has(error.code);

/** How long a page waits before it enters again, in milliseconds: twice as long each time. */
const [FIRST, LONGEST] = [100, 5_000];
/** And how long when the server has no room. Somebody has to close a board first. */
const FOR_ROOM = [5_000, 10_000, 20_000, 30_000] as const;

/**
 * quickdraw-ui, to go with a later version: a server knows the last 400 strokes of a board, and refuses one that
 * somebody has made before those. But a page that waits sends the same stroke each time, however old it gets. So
 * when the server has done nothing of one this old, the page hears that a name was taken. Then it makes the stroke
 * anew, on the board as it's now.
 */
const OLD = 300;
const ANEW: Answer = { isTaken: true, wrong: [] };

/** Those who want to hear something. */
type Ears<Item> = Set<(item: Item) => void>;
function listen<Item>(ears: Ears<Item>, heard: (item: Item) => void): () => void {
  ears.add(heard);
  return () => {
    ears.delete(heard);
  };
}
function tell<Item>(ears: Ears<Item>, item: Item): void {
  for (const heard of [...ears]) heard(item);
}

/** A feed gives everything it holds each time. This tells only what is new in it. */
function onNew<Item>(heard: (news: readonly Item[]) => void): (items: readonly Item[]) => void {
  let last: Item | undefined;
  return (items) => {
    const known = last === undefined ? -1 : items.lastIndexOf(last);
    last = items.at(-1) ?? last;
    heard(items.slice(known + 1));
  };
}

/**
 * What comes over the line: the whole board, or a stroke. Or a newer server has written the board, and
 * this one can't read it, as during a deploy.
 */
type BoardItem = Start | Stroke | Newer;

export class BoardWire implements Wire {
  /** The name of this open page: its strokes, its hand and its undo go by it. */
  public readonly page: string;
  /** Where this page's hand goes. */
  private readonly channel;
  private readonly threads: TalkWire;
  private readonly items: Ears<BoardItem> = new Set();
  private readonly others: Ears<PageHand> = new Set();
  private readonly lines: Ears<Line> = new Set();
  private now: Line = { isUp: false, canDraw: false };
  /** The stroke that the server hasn't answered. */
  private unsent: string | undefined;
  /** The number of the newest stroke that has come. Without one, this page hasn't been at the board yet. */
  private newest: number | undefined;
  /** Why this page can't come back to the board. */
  private refusal: QuickdrawError | undefined;
  /** Whose hands the page shows. */
  private readonly shown = new Map<string, Who>();
  /** Counts how often the page came to the board, so an answer from an earlier time does nothing. */
  private visit = 0;
  /** How often it has come in vain, one time after another. */
  private tries = 0;
  /** The same for want of room, also for a stroke. */
  private full = 0;
  /** Whether it has said that it waits for room. */
  private hasTold = false;
  private again: ReturnType<typeof setTimeout> | undefined;
  /** Counts the strokes that it was given to send. The same one can come again while it still waits. */
  private sends = 0;
  /** Ends the wait of a stroke. */
  private wake: () => void = () => undefined;
  /** Lets go of the strokes, */
  private letGo: () => void = () => undefined;
  /** and of all that it hears, when it leaves the board, */
  private readonly feeds: (() => void)[] = [];
  /** and when it never comes back. */
  private readonly ends: (() => void)[];

  /** The line comes up by itself once the connection does, now and after every break. */
  constructor(
    private readonly connection: QuickdrawConnection,
    private readonly options: Options,
  ) {
    this.page = options.page;
    this.threads = new TalkWire((kind, method, input, timeoutMs) =>
      timeoutMs !== undefined || this.isConnected()
        ? this.call(method, { id: options.id, ...input }, { kind, timeoutMs })
        : Promise.reject(new QuickdrawError("CONFLICT", "There's no connection")),
    );
    const store = liveStoreOf(connection);
    this.channel = channelOf(store, { contract: boardContract, channel: "hand" });
    // Somebody has given this person another level
    const levels = onEvent(store, { contract: boardContract, event: "level" }, (said) => {
      if (said.id === options.id) this.turn({ canDraw: said.canDraw });
    });
    this.ends = [
      connection.subscribe(() => {
        if (this.isConnected()) return;
        this.leave();
        this.hasRoom();
      }),
      connection.onHello(() => void this.enter()),
      (): void => {
        levels.release();
      },
    ];
  }

  /**
   * Hears the whole board first, and again each time the line is back. After that every stroke, in
   * order. A page that has missed one follows anew, so then the whole board comes once more. While a
   * newer server has the board, `isNewer` comes in its place, and that server gives it to the page.
   */
  public follow(heard: (item: BoardItem) => void): () => void {
    if (this.now.isUp) this.hearAnew();
    return listen(this.items, heard);
  }

  /** Hears the others' hands. */
  public hands(heard: (hand: PageHand) => void): () => void {
    return listen(this.others, heard);
  }

  /** Hears how the line is, now and whenever that changes. */
  public line(heard: (line: Line) => void): () => void {
    heard(this.now);
    return listen(this.lines, heard);
  }

  /** What people and agents say to each other here, beside the drawing. */
  public get talk(): Talk {
    return this.threads;
  }

  /** Whether something was drawn or said that may be on this page only. */
  public get hasUnsent(): boolean {
    return this.unsent !== undefined || this.threads.hasUnsent;
  }

  /**
   * What the server said to a stroke. Without `n` it's refused for good, and one that
   * is too long doesn't leave at all. While the server has no room for it, there's no
   * answer. It rejects when nobody knows whether the stroke arrived. The whole board
   * then comes once more, and says so.
   */
  public async send(sent: Sent): Promise<Answer> {
    const why = this.refusal?.message ?? tooLong(sent);
    if (why !== undefined) return { wrong: [why] };
    this.unsent = sent.id;
    if (!this.now.isUp) throw new QuickdrawError("CONFLICT", "There's no connection");
    const { visit } = this;
    const turn = (this.sends += 1);
    const isLast = (): boolean => visit === this.visit && turn === this.sends;
    const ends = (answer: Answer): Answer => {
      this.unsent = undefined;
      if (isLast()) this.hasRoom();
      return answer;
    };
    this.wake();
    for (;;) {
      try {
        const answer = await this.call<Answer>("stroke", { id: this.options.id, sent });
        return ends(answer.n === undefined && this.isOld(sent) ? ANEW : answer);
      } catch (error) {
        if (isFinal(error)) return ends({ wrong: [error.message] });
        if (!isNoRoom(error)) {
          if (visit === this.visit && this.isConnected()) this.comeBack();
          throw error;
        }
        if (isLast()) await this.waitForRoom(error);
        // Meanwhile the line can have gone, or the page has sent the same stroke once more
        if (!isLast()) throw error;
      }
    }
  }

  /** Whether others have drawn so much since then that no server knows any more what was there. */
  private isOld({ at }: Sent): boolean {
    return (this.newest ?? 0) - at > OLD;
  }

  /**
   * The server has no room, or too much of this person's waits already. Only the first is told, and stays
   * so until something goes through. Answers how long the page waits before it asks again.
   */
  private noRoom(error: unknown): number {
    const { onWaits, waits = FOR_ROOM } = this.options;
    if (!this.hasTold && !isOnlyYours(error)) {
      this.hasTold = true;
      onWaits?.(true);
    }
    this.full += 1;
    return waits[this.full - 1] ?? waits.at(-1) ?? 0;
  }

  /** There's room again, or it's not for that that the page waits. */
  private hasRoom(): void {
    this.full = 0;
    if (!this.hasTold) return;
    this.hasTold = false;
    this.options.onWaits?.(false);
  }

  private waitForRoom(error: unknown): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, this.noRoom(error));
      this.wake = (): void => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  /**
   * What this page's hand does. The first one is how the others see that somebody has come. Nobody
   * has to hear all of it, so while the line is down it isn't kept.
   */
  public hand(hand: Hand): void {
    if (this.now.isUp) this.show(hand);
  }

  private show(hand: Hand): void {
    this.channel.send({ id: this.options.id, page: this.page, hand });
  }

  /**
   * Leaves the board for good, and says so, or the server would keep it open for a while. The connection
   * stays. Whoever closes that as well does it a moment later: a server forgets what comes together with it.
   */
  public close(): void {
    this.show({});
    this.leave();
    for (const end of this.ends.splice(0)) end();
  }

  private isConnected(): boolean {
    return this.connection.getState().status === "connected";
  }

  private call<T>(
    method: string,
    input: object,
    { kind = "mutation", timeoutMs }: Pick<CallRequest, "kind" | "timeoutMs"> = {},
  ): Promise<T> {
    const service = boardContract.name;
    return callData<T>(this.connection, { service, method, input, kind, timeoutMs });
  }

  private turn(next: Partial<Line>): void {
    const { isUp, canDraw } = this.now;
    this.now = { isUp, canDraw, ...next };
    if (this.now.isUp !== isUp || this.now.canDraw !== canDraw) tell(this.lines, this.now);
  }

  private leave(): void {
    this.visit += 1;
    clearTimeout(this.again);
    this.wake();
    this.letGo();
    for (const release of this.feeds.splice(0)) release();
    this.threads.leaves();
    this.turn({ isUp: false });
    // Nobody tells any more who goes. So they all have, until the line is back
    const shown = [...this.shown];
    this.shown.clear();
    for (const [page, by] of shown) tell(this.others, { by, page });
  }

  /** Enters again in a moment, unless a new connection is quicker. */
  private comeBack(wait = Math.min(LONGEST, FIRST * 2 ** Math.min(this.tries, 10))): void {
    this.leave();
    this.again = setTimeout(() => void this.enter(), wait);
    this.tries += 1;
  }

  private async enter(): Promise<void> {
    this.leave();
    const { visit } = this;
    // A page that comes back says so, and gets in sooner when there's little room
    const input = { id: this.options.id, page: this.page, at: this.newest };
    try {
      const { canDraw } = await this.call<{ canDraw: boolean }>("enter", input);
      if (visit !== this.visit) return;
      this.turn({ canDraw });
      this.hear();
    } catch (error) {
      if (visit === this.visit) this.fail(error);
    }
  }

  /** The server doesn't let this page in, or something went wrong. */
  private fail(error: unknown): void {
    if (!isFinal(error)) {
      this.comeBack(isNoRoom(error) ? this.noRoom(error) : undefined);
      return;
    }
    this.close();
    // and what is only on this page stays there
    [this.refusal, this.unsent] = [error, undefined];
    this.options.onRefused(error);
  }

  /** The strokes begin with the whole board. */
  private hearStrokes(): void {
    const strokes = onNew<BoardItem>((items) => {
      for (const item of items) {
        if ("n" in item) this.newest = item.n;
        // Whoever hears the whole board may send something at once. And a page at which there's
        // none has a line all the same: it says why
        if (!("changes" in item)) {
          this.tries = 0;
          this.hasRoom();
          this.turn({ isUp: true });
        }
        tell(this.items, item);
      }
    });
    const at = { contract: boardContract, scope: this.options.id, stream: "strokes" } as const;
    const feed = holdStream(liveStoreOf(this.connection), at, ({ items, error }) => {
      if (error === null) strokes(items);
      else this.fail(error);
    });
    this.letGo = (): void => {
      feed.release();
    };
  }

  /** The same from the beginning. The page stays at the board meanwhile, and nobody sees anything of it. */
  private hearAnew(): void {
    this.letGo();
    // quickdraw keeps a stream for whoever takes it again in the same moment
    const soon = setTimeout(() => {
      this.hearStrokes();
    });
    this.letGo = (): void => {
      clearTimeout(soon);
    };
  }

  private hear(): void {
    const store = liveStoreOf(this.connection);
    this.hearStrokes();
    const hands = onNew<PageHand>((items) => {
      for (const hand of items) this.see(hand);
    });
    let isFirst = true;
    const threads = onNew<ThreadNews>((items) => {
      if (isFirst) this.threads.comes(items);
      else this.threads.hears(items);
      isFirst = false;
    });
    const at = { contract: boardContract, scope: this.options.id };
    const feeds = [
      holdStream(store, { ...at, stream: "hands" }, ({ items, error }) => {
        if (error === null) hands(items);
        else this.fail(error);
      }),
      holdStream(store, { ...at, stream: "threads" }, ({ items, isLoading, error }) => {
        // One can draw without them, such as on a server that doesn't have them yet
        if (!isLoading && error === null) threads(items);
      }),
    ];
    for (const feed of feeds) {
      this.feeds.push(() => {
        feed.release();
      });
    }
  }

  private see(hand: PageHand): void {
    const { by, page, ...does } = hand;
    if (page === this.page) return;
    if (Object.keys(does).length === 0) this.shown.delete(page);
    else this.shown.set(page, by);
    tell(this.others, hand);
  }
}
