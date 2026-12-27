// The keys with which somebody's agents draw on their boards. It knows no page, as
// boards.ts, so a test runs it against the real server.
import type { OutputOf } from "@fitzzero/quickdraw-core";
import { type QuickdrawConnection, callData } from "@fitzzero/quickdraw-core/client/core";
import { boardContract } from "@project/shared";
import { ago, dateOf } from "./words";

type Contract = typeof boardContract;

/** A key in the list. */
export interface KeyRow {
  readonly id: string;
  readonly name: string;
  /** When an agent used it last, and when it ends. */
  readonly about: string;
}
/** What there is to say about them right now. Where a server takes no keys, it's "off". */
export type Seen =
  | { readonly is: "connecting" | "failed" | "off" }
  | { readonly is: "there"; readonly rows: readonly KeyRow[] };

/** Nobody tells the page when an agent uses a key, so it asks this often. */
const TICK = 10_000;

export class Keys {
  private show: (seen: Seen) => void = () => undefined;
  private isThere = false;
  /** Counts how often the list was asked for. Only the last answer counts. */
  private asked = 0;

  constructor(private readonly connection: QuickdrawConnection) {}

  /** `show` hears what the list has to say, now and whenever that changes. Answers with how to stop. */
  public follow(show: (seen: Seen) => void): () => void {
    this.show = show;
    this.isThere = false;
    show({ is: "connecting" });
    const load = (): void => void this.load();
    const timer = setInterval(load, TICK);
    load();
    return () => {
      clearInterval(timer);
      this.asked += 1;
      this.show = () => undefined;
    };
  }

  /** Whether this server takes keys at all. */
  public async areTaken(): Promise<boolean> {
    const { api } = await this.call("keys", {}).catch(() => ({ api: null }));
    return api !== null;
  }

  /**
   * Makes a key. Answers with the two lines that go into the environment of the
   * agent. Nobody can ask for them again.
   */
  public async make(name: string): Promise<string> {
    const { api, key } = await this.call("makeKey", { name });
    void this.load();
    return `BOARD_URL=${api}\nBOARD_KEY=${key}`;
  }

  public async takeBack(id: string): Promise<void> {
    await this.call("takeKeyBack", { key: id });
    await this.load();
  }

  private call<M extends "keys" | "makeKey" | "takeKeyBack">(method: M, input: object) {
    const kind = method === "keys" ? "query" : "mutation";
    const service = boardContract.name;
    return callData<OutputOf<Contract, M>>(this.connection, { service, method, kind, input });
  }

  private async load(): Promise<void> {
    this.asked += 1;
    const { asked } = this;
    try {
      const { api, keys } = await this.call("keys", {});
      if (asked !== this.asked) return;
      this.isThere = true;
      const now = Date.now();
      const rows = keys.map(({ id, name, lastUsedAt, expiresAt }) => {
        const used =
          lastUsedAt === null ? "Never used" : `Last used: ${ago(Date.parse(lastUsedAt), now)}`;
        const ends = dateOf(Date.parse(expiresAt), now);
        return { id, name: name ?? "On this machine", about: `${used} · ends ${ends}` };
      });
      this.show(api === null ? { is: "off" } : { is: "there", rows });
    } catch {
      // What is there already stays
      if (asked === this.asked && !this.isThere) this.show({ is: "failed" });
    }
  }
}
