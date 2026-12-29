/**
 * The way from pages to a server, through this process: a test can cut it, let
 * what one side says get lost, and lead it to another server on another port.
 */

import { connect, createServer, type Socket } from "node:net";

const portOf = (url: string): number => Number(new URL(url).port);

export class Line {
  /** What the pages send gets lost. */
  public isMute = false;
  /** What the server answers gets lost. */
  public isDeaf = false;
  private readonly pairs = new Set<readonly [Socket, Socket]>();

  private constructor(
    private to: number,
    private readonly port: number,
    private readonly stop: () => void,
  ) {}

  /** Opens a line to the server at this address. */
  public static async open(url: string): Promise<Line> {
    const server = createServer((page) => {
      line.carry(page);
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    const line = new Line(portOf(url), port, () => server.close());
    return line;
  }

  /** The address that the pages know, whichever server is behind it. */
  public get url(): string {
    return `http://127.0.0.1:${String(this.port)}`;
  }

  /** From the next connection on, the pages reach the server at this address. */
  public lead(url: string): void {
    this.to = portOf(url);
  }

  /** Every connection breaks, as when the network goes away. The next ones are whole again. */
  public cut(): void {
    for (const pair of this.pairs) for (const socket of pair) socket.destroy();
    this.isMute = false;
    this.isDeaf = false;
  }

  public close(): void {
    this.cut();
    this.stop();
  }

  private carry(page: Socket): void {
    const server = connect(this.to, "127.0.0.1");
    const pair = [page, server] as const;
    this.pairs.add(pair);
    page.on("data", (data) => {
      if (!this.isMute) server.write(data);
    });
    server.on("data", (data) => {
      if (!this.isDeaf) page.write(data);
    });
    for (const socket of pair) {
      socket.on("error", () => undefined);
      socket.on("close", () => {
        this.pairs.delete(pair);
        page.destroy();
        server.destroy();
      });
    }
  }
}
