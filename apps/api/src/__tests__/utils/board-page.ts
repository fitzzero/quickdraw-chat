/**
 * A page at a board, without a picture: quickdraw-ui's `Copy` at the end of the
 * line that the quickdraw-ui app's page has (`BoardWire`). It draws at once, and
 * sends one stroke at a time.
 */

import type { QuickdrawError } from "@fitzzero/quickdraw-core";
import {
  createQuickdrawConnection,
  type QuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import type { Sent, Start, Stroke } from "@fitzzero/quickdraw-ui/board";
import { Copy } from "@fitzzero/quickdraw-ui/unstable";
import { BoardWire, type PageHand } from "@project/shared/board-wire";

export class BoardPage {
  public readonly copy: Copy;
  /** What the page told its person: why something isn't there. */
  public readonly said: string[] = [];
  /** The strokes of which the server has done nothing. They're gone from the page as well. */
  public readonly refusals: Sent[] = [];
  /** The hands of the others at the board, by page. */
  public readonly hands = new Map<string, PageHand>();
  public canDraw = false;
  /** Why it isn't at the board, if the server didn't let it in or sent it away. */
  public refused: QuickdrawError | undefined;
  /** The server has no room for its board, or for what was drawn here. */
  public isWaiting = false;
  /** All that it has said about that, in order. */
  public readonly waits: boolean[] = [];
  /** How often the whole board has come. */
  public comes = 0;
  public readonly wire: BoardWire;
  private readonly connection: QuickdrawConnection;
  /** The next stroke of somebody else gets lost on its way. */
  public losesNext = false;
  /** Whether the board has arrived, and says everything that the server knows. */
  private isOpen = false;
  private isSending = false;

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
    this.wire = new BoardWire(this.connection, {
      id: board,
      page: name,
      onRefused: (why) => {
        this.refused = why;
      },
      onWaits: (isWaiting) => {
        this.isWaiting = isWaiting;
        this.waits.push(isWaiting);
      },
      // A real page takes seconds
      waits: [50, 100],
    });
    this.follow();
    this.wire.hands((hand) => this.hands.set(hand.page, hand));
    this.wire.line(({ isUp, canDraw }) => {
      this.canDraw = canDraw;
      if (!isUp) this.isOpen = false;
    });
    this.connection.open();
  }

  /** Closes the page, as whoever closes a tab: it says so, and a moment later its line is gone. */
  public close(): void {
    this.wire.close();
    setTimeout(() => {
      this.connection.close();
    }, 50);
  }

  /** Its connection, for a test that goes past the page. */
  public get socket(): QuickdrawConnection["socket"] {
    return this.connection.socket;
  }

  /** Whether it only looks at the board, because it's too old for that, or its server is. */
  public get isOld(): boolean {
    return this.copy.isOld;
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

  private follow(): void {
    const leave = this.wire.follow((item) => {
      if ("isNewer" in item) {
        // As quickdraw-ui's own page, it keeps what it has drawn, and draws nothing more until the
        // whole board comes
        [this.copy.isOld, this.isOpen] = [true, false];
        return;
      }
      if ("text" in item || (this.isOpen && item.n <= this.copy.n + 1)) {
        this.hear(item);
        return;
      }
      if (!this.isOpen) return;
      // It has missed one. As quickdraw-ui's own page, it waits for the whole board now
      this.isOpen = false;
      leave();
      this.follow();
    });
  }

  private hear(item: Start | Stroke): void {
    if ("text" in item) {
      this.comes += 1;
      const why = this.copy.open(item);
      if (why !== undefined) this.said.push(why);
      this.isOpen = true;
    } else if (this.losesNext && item.page !== this.name) {
      this.losesNext = false;
      return;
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
    try {
      const answer = await this.wire.send(sent);
      this.said.push(...answer.wrong);
      // When a name was taken, it goes again with another one
      if (answer.n === undefined && answer.isTaken !== true) this.refusals.push(sent);
      this.copy.ack(sent.id, answer);
    } catch {
      // Nobody knows whether it has arrived. The board comes once more, and then it goes again
      this.isOpen = false;
    } finally {
      this.isSending = false;
    }
    await this.send();
  }
}
