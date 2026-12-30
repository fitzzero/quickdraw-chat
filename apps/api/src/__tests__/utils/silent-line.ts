/**
 * The way from the server to PostgreSQL, through this process. It can go silent, as when a proxy
 * drops a connection without telling anybody: nothing gets through any more, and neither side hears
 * that the other one has gone.
 */

import { connect, createServer, type Socket } from "node:net";

interface Pair {
  readonly near: Socket;
  readonly far: Socket;
  /** What didn't get through, in its order. */
  readonly kept: (() => void)[];
  isDead: boolean;
}

export class SilentLine {
  private isSilent = false;
  private losesCommit = false;
  private readonly pairs = new Set<Pair>();

  private constructor(
    /** The database's address, by way of this line. */
    public readonly url: string,
    private readonly stop: () => void,
  ) {}

  public static async open(database: string): Promise<SilentLine> {
    const to = new URL(database);
    // Half open, so that the end of one side is news for the other one only if it gets through
    const server = createServer({ allowHalfOpen: true }, (near) => {
      line.carry(near, connect({ host: to.hostname, port: Number(to.port || 5432) }));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    const here = new URL(database);
    here.hostname = "127.0.0.1";
    here.port = String(typeof address === "object" && address !== null ? address.port : 0);
    const line = new SilentLine(here.href, () => server.close());
    return line;
  }

  /** From now on nothing gets through, on the lines that are there and on new ones. */
  public goSilent(): void {
    this.isSilent = true;
  }

  /** The next COMMIT still arrives. Its answer doesn't, and nothing else on that line. New ones work. */
  public loseNextCommit(): void {
    this.losesCommit = true;
  }

  /** What was sent meanwhile arrives after all, and everything after it. */
  public goOn(): void {
    this.isSilent = false;
    for (const { kept } of this.pairs) for (const send of kept.splice(0)) send();
  }

  /** New lines work again. Those that were silent stay it for ever, and the database never hears of that. */
  public forget(): void {
    this.isSilent = false;
    for (const pair of this.pairs) {
      pair.isDead = true;
      pair.kept.length = 0;
    }
  }

  /** The silent lines break, and new ones work again. */
  public cut(): void {
    this.isSilent = false;
    for (const { near, far } of this.pairs) {
      near.destroy();
      far.destroy();
    }
    this.pairs.clear();
  }

  public close(): void {
    this.cut();
    this.stop();
  }

  private carry(near: Socket, far: Socket): void {
    const pair: Pair = { near, far, kept: [], isDead: false };
    this.pairs.add(pair);
    const pass = (send: () => void): void => {
      if (pair.isDead) return;
      if (this.isSilent || pair.kept.length > 0) pair.kept.push(send);
      else send();
    };
    for (const [from, to] of [
      [near, far],
      [far, near],
    ] as const) {
      from.on("data", (data) => {
        pass(() => to.write(data));
        if (!this.losesCommit || from !== near || !data.includes("COMMIT")) return;
        this.losesCommit = false;
        pair.isDead = true;
      });
      from.on("end", () => {
        pass(() => to.end());
      });
      from.on("error", () => {
        pass(() => to.destroy());
      });
    }
  }
}
