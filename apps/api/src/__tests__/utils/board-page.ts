/**
 * A page at a board, without a picture: quickdraw-ui's `Copy` on the typed
 * client's connection, as the experimental app's page will have it. It draws at
 * once and sends one stroke at a time.
 *
 * On every connection it enters the board first, then follows it, then sends
 * what waits. The order matters: the page may come from another server, with
 * strokes that this one hasn't seen yet. `enter` makes it look, or the page
 * would believe that the board went back, and leave out what it hadn't sent.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  callData,
  createQuickdrawConnection,
  holdStream,
  liveStoreOf,
  type QuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import {
  Copy,
  type Hand,
  type Start,
  type Stroke,
  type Who,
  type Wire,
} from "@fitzzero/quickdraw-ui/board";
import { boardContract } from "@project/shared";

type SeenHand = Hand & { by: Who; page: string };

/** Whether a stroke was refused for good. After any other error it may have been drawn, or may be yet. */
const isRefused = (error: unknown): error is QuickdrawError =>
  error instanceof QuickdrawError && ["FORBIDDEN", "NOT_FOUND", "VALIDATION"].includes(error.code);

/** A feed gives everything it holds each time. This tells only what is new in it. */
function onNew<Item>(heard: (item: Item) => void): (feed: { items: readonly Item[] }) => void {
  let last: Item | undefined;
  return ({ items }) => {
    const known = last === undefined ? -1 : items.lastIndexOf(last);
    last = items.at(-1) ?? last;
    for (const item of items.slice(known + 1)) heard(item);
  };
}

/** A board's only door to the outside, on the typed client. */
function boardWire(
  connection: QuickdrawConnection,
  id: string,
  page: string,
): Wire & { enter(): Promise<{ me: Who; canDraw: boolean }> } {
  const store = liveStoreOf(connection);
  const call = <T>(method: string, input: object): Promise<T> =>
    callData<T>(connection, { service: "boardService", method, input, kind: "mutation" });
  return {
    enter: () => call("enter", { id, page }),
    send: (sent) => call("stroke", { id, sent }),
    follow: (heard) => {
      const target = { contract: boardContract, stream: "strokes", scope: id } as const;
      const feed = holdStream(store, target, onNew(heard));
      return () => {
        feed.release();
      };
    },
    hand: (hand) => {
      connection.socket.volatile.emit("qd:ch", ["boardService", "hand", { id, page, hand }]);
    },
    hands: (heard) => {
      const target = { contract: boardContract, stream: "hands", scope: id } as const;
      const feed = holdStream(store, target, onNew(heard));
      return () => {
        feed.release();
      };
    },
  };
}

/** How long a page waits before it comes again, when the server couldn't take a stroke. */
const MOMENT = 100;

export class BoardPage {
  public readonly copy: Copy;
  /** What the page told its person: why something isn't there. */
  public readonly said: string[] = [];
  /** The hands of the others at the board, by page. */
  public readonly hands = new Map<string, SeenHand>();
  public canDraw = false;
  public readonly wire: ReturnType<typeof boardWire>;
  private readonly connection: QuickdrawConnection;
  /** Counts how often the page came to the board, so an answer from an earlier time does nothing. */
  private visit = 0;
  /** Whether the board has arrived since the page came. */
  private isOpen = false;
  private isSending = false;
  private readonly ends: (() => void)[] = [];

  constructor(
    url: string,
    board: string,
    public readonly name: string,
    auth: Record<string, unknown>,
  ) {
    this.copy = new Copy(name);
    this.connection = createQuickdrawConnection({
      url,
      auth,
      transports: ["websocket"],
      socketOptions: { reconnectionDelay: 20, reconnectionDelayMax: 50 },
    });
    this.wire = boardWire(this.connection, board, name);
    this.connection.subscribe(() => {
      if (this.connection.getState().status !== "connected") this.leave();
    });
    this.connection.onHello(() => void this.enter());
    this.connection.open();
  }

  public close(): void {
    this.leave();
    this.connection.close();
  }

  /** Its connection, as the server knows it. */
  public get socketId(): string {
    return this.connection.socket.id ?? "";
  }

  /** Whether everything drawn here has reached the server and come back. */
  public get isDone(): boolean {
    return this.isOpen && this.copy.mine.length === 0;
  }

  public draw(...[changes, beside]: Parameters<Copy["make"]>): void {
    this.copy.make(changes, beside);
    void this.send();
  }

  /** Takes back this page's last stroke. */
  public undo(): void {
    this.copy.undo();
    void this.send();
  }

  private leave(): void {
    this.visit += 1;
    this.isOpen = false;
    this.hands.clear();
    for (const end of this.ends.splice(0)) end();
  }

  private async enter(): Promise<void> {
    this.leave();
    const { visit } = this;
    try {
      const { canDraw } = await this.wire.enter();
      if (visit !== this.visit) return;
      this.canDraw = canDraw;
      this.ends.push(
        this.wire.follow((item) => {
          this.hear(item);
        }),
        this.wire.hands((hand) => {
          if (hand.page !== this.name) this.hands.set(hand.page, hand);
        }),
      );
    } catch (error) {
      if (visit === this.visit && !isRefused(error)) this.comeBack();
    }
  }

  /** Enters again in a moment, unless a new connection is quicker. */
  private comeBack(): void {
    this.leave();
    const { visit } = this;
    setTimeout(() => {
      if (visit === this.visit) void this.enter();
    }, MOMENT);
  }

  private hear(item: Start | Stroke): void {
    if ("text" in item) {
      const why = this.copy.open(item);
      if (why !== undefined) this.said.push(why);
      this.isOpen = true;
    } else {
      this.copy.hear(item);
    }
    void this.send();
  }

  /** Sends what waits, one stroke after the other. */
  private async send(): Promise<void> {
    if (!this.isOpen || this.isSending) return;
    const sent = this.copy.retry() ?? this.copy.next();
    if (sent === undefined) return;
    this.isSending = true;
    const { visit } = this;
    try {
      const answer = await this.wire.send(sent);
      this.said.push(...answer.wrong);
      this.copy.ack(sent.id, answer);
    } catch (error) {
      if (isRefused(error)) {
        this.said.push(error.message);
        this.copy.refused(sent.id, false);
      } else if (visit === this.visit) {
        // It goes again with the same id, once the page has entered again
        this.comeBack();
      }
    } finally {
      this.isSending = false;
    }
    await this.send();
  }
}
