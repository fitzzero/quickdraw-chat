// The closed door of a board: somebody has its address, but nobody has shared it with
// them. They can knock, and wait until somebody lets them in. All of that looks the same
// where there's no board at all, so a stranger learns nothing.
import {
  type QuickdrawConnection,
  type WhoIsHere,
  callData,
  liveStoreOf,
  onEvent,
} from "@fitzzero/quickdraw-core/client/core";
import { KNOCK_LASTS, boardContract } from "@project/shared";

/**
 * How it stands at the door: this person hasn't knocked, or somebody may see it, or
 * nobody has opened for a while, or the knock didn't get through. Or they can't wait
 * here any longer.
 */
export type AtDoor = "closed" | "knocked" | "nobody" | "unheard" | "signed out" | "failed";

interface Around {
  /** Who is at the page. There's one of these for each connection. */
  readonly here: WhoIsHere;
  /** Somebody has let this person in. It's called once, and then the door is over. */
  readonly onOpen: () => void;
  readonly show: (now: AtDoor) => void;
  readonly lasts?: number;
}

const { name: service } = boardContract;

export class Door {
  private now: AtDoor = "closed";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly ends: (() => void)[];

  constructor(
    private readonly connection: QuickdrawConnection,
    private readonly id: string,
    private readonly around: Around,
  ) {
    const news = { contract: boardContract, event: "level" } as const;
    const levels = onEvent(liveStoreOf(connection), news, (said) => {
      if (said.id === id) this.open();
    });
    this.ends = [
      () => {
        levels.release();
      },
      connection.onHello(() => void this.look(this.now === "knocked")),
      around.here.subscribe(({ is }) => {
        if (is === "signed out") this.turn(is);
        else if (is === "too old") this.turn("failed");
      }),
    ];
    around.show(this.now);
  }

  /** Whoever can let this person in sees that they are here. */
  public async knock(): Promise<void> {
    this.turn("knocked");
    const { lasts = KNOCK_LASTS } = this.around;
    this.timer = setTimeout(() => {
      this.turn("nobody");
    }, lasts);
    try {
      const input = { id: this.id };
      await callData(this.connection, { service, method: "knock", kind: "mutation", input });
    } catch {
      this.turn("unheard");
    }
  }

  public leave(): void {
    clearTimeout(this.timer);
    for (const end of this.ends.splice(0)) end();
  }

  /** On a new connection: it may have opened meanwhile, and nobody there knows of an earlier knock. */
  private async look(hadKnocked: boolean): Promise<void> {
    try {
      const input = { id: this.id };
      await callData(this.connection, { service, method: "get", kind: "query", input });
      this.open();
    } catch {
      if (hadKnocked && this.now === "knocked") await this.knock();
    }
  }

  private open(): void {
    if (this.ends.length === 0) return;
    this.leave();
    this.around.onOpen();
  }

  private turn(now: AtDoor): void {
    if (this.ends.length === 0) return;
    clearTimeout(this.timer);
    this.now = now;
    this.around.show(now);
  }
}
