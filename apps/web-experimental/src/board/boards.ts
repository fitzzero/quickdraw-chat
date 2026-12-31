// The boards that somebody may see, live from the server. It knows no page, as
// live.ts, so a test runs it against the real server.
import type { EntityOf } from "@fitzzero/quickdraw-core";
import {
  type EntitySnapshot,
  type Holding,
  type LiveStore,
  type QuickdrawConnection,
  callData,
  holdEntity,
  liveStoreOf,
  onEvent,
  whoIsHere,
} from "@fitzzero/quickdraw-core/client/core";
import { boardContract } from "@project/shared";
import { People } from "../people";
import { ago, companyOf } from "./words";

type Board = EntityOf<typeof boardContract>;

/** A board in the list. It stays the same object as long as it says the same. */
export interface Row {
  readonly id: string;
  readonly title: string;
  /** Who else is on it, and when it was drawn on last. */
  readonly about: string;
  /** Whose it is, unless it's one's own. */
  readonly owner: string | undefined;
  /** The names of the others on it, or of the first few and how many more there are. */
  readonly others: readonly string[];
}
/** What the list has to say right now. */
export type Seen =
  | { readonly is: "connecting" | "signed out" | "failed" }
  | { readonly is: "there"; readonly rows: readonly Row[]; readonly hasMore: boolean };

/** So many boards at first, and so many more each time. The server lists no more than 200. */
const [STEP, MOST] = [50, 200];
/** A row says the names of so many others at most, or of one less and how many more there are. */
const NAMED = 3;
/** How often "5 minutes ago" is worked out anew. */
const TICK = 30_000;

/** A row that was deleted, or that this person may not see any more. */
const isGone = ({ isRemoved, error }: EntitySnapshot<unknown>): boolean =>
  isRemoved || error?.code === "FORBIDDEN";

export class Boards {
  private readonly store: LiveStore;
  /** For somebody else, it loads the page anew. */
  private readonly here: ReturnType<typeof whoIsHere>;
  private show: (seen: Seen) => void = () => undefined;
  private userId: string | undefined;
  /** What the server listed, */
  private listed: readonly Board[] | undefined;
  /** each of those live, */
  private readonly live = new Map<string, Holding<EntitySnapshot<Board>>>();
  /** the people on them, */
  private readonly people: People;
  /** and what the list said about each the last time. */
  private readonly rows = new Map<string, Row>();
  private limit = STEP;
  private hasMore = false;
  private hasFailed = false;
  /** Everybody's name was there once. Until then the list waits, or its rows would change at once. */
  private isWhole = false;
  /** Counts how often the list was asked for. Only the last answer counts. */
  private asked = 0;
  private isDue = false;

  constructor(private readonly connection: QuickdrawConnection) {
    this.store = liveStoreOf(connection);
    this.here = whoIsHere(connection);
    this.people = new People(this.store, () => {
      this.tell();
    });
  }

  /** `show` hears what the list has to say, now and whenever that changes. Answers with how to stop. */
  public follow(show: (seen: Seen) => void): () => void {
    this.show = show;
    const timer = setInterval(this.tell, TICK);
    // Somebody has shared a board with this person
    const levels = onEvent(this.store, { contract: boardContract, event: "level" }, () => {
      this.refresh();
    });
    const ends = [
      this.here.subscribe(this.tell),
      this.connection.onHello(({ userId }) => {
        if (userId !== this.userId) this.forget();
        this.userId = userId ?? undefined;
        this.refresh();
      }),
    ];
    this.tell();
    return () => {
      clearInterval(timer);
      levels.release();
      for (const end of ends) end();
      this.forget();
      this.show = () => undefined;
    };
  }

  /** Asks for the list again. Nobody hears of a board that was made elsewhere. */
  public refresh(): void {
    void this.load();
  }

  /** Shows older boards, too. */
  public more(): void {
    this.limit = Math.min(MOST, this.limit + STEP);
    this.refresh();
  }

  /** Makes an empty board, and answers with its id. */
  public async create(title: string): Promise<string> {
    const input = { title };
    const { id } = await this.call<Board>({ method: "create", kind: "mutation", input });
    return id;
  }

  /** Deletes one's own board. The row goes by itself, here and wherever else the list is open. */
  public async delete(id: string): Promise<void> {
    await this.call({ method: "delete", kind: "mutation", input: { id } });
  }

  /** Goes from somebody else's board. */
  public async goFrom(id: string): Promise<void> {
    await this.call({ method: "leave", kind: "mutation", input: { id } });
  }

  /** Soon, and once for everything that has changed at the same time. */
  private readonly tell = (): void => {
    if (this.isDue) return;
    this.isDue = true;
    queueMicrotask(() => {
      this.isDue = false;
      this.show(this.seen());
    });
  };

  private call<T>(request: { method: string; kind: "query" | "mutation"; input: object }) {
    return callData<T>(this.connection, { service: boardContract.name, ...request });
  }

  private async load(): Promise<void> {
    if (this.userId === undefined) return;
    this.asked += 1;
    const { asked } = this;
    try {
      const sort = { field: "updatedAt", direction: "desc" };
      const { items, nextCursor } = await this.call<{
        items: readonly Board[];
        nextCursor: string | null;
      }>({ method: "list", kind: "query", input: { limit: this.limit, sort } });
      if (asked !== this.asked) return;
      this.hasMore = nextCursor !== null && this.limit < MOST;
      this.hold(items);
    } catch {
      if (asked !== this.asked) return;
      // What is there already stays
      this.hasFailed = true;
    }
    this.tell();
  }

  /** Follows each board of the list, and no other one. */
  private hold(boards: readonly Board[]): void {
    this.listed = boards;
    const ids = new Set(boards.map(({ id }) => id));
    for (const id of [...this.live.keys()]) {
      if (!ids.has(id)) this.leave(id);
    }
    for (const id of ids) {
      if (this.live.has(id)) continue;
      this.live.set(id, holdEntity(this.store, { contract: boardContract, id }, this.tell));
    }
  }

  private leave(id: string): void {
    this.live.get(id)?.release();
    this.live.delete(id);
    this.rows.delete(id);
    this.listed = this.listed?.filter((board) => board.id !== id);
  }

  private forget(): void {
    this.asked += 1;
    this.hold([]);
    this.people.release();
    [this.listed, this.isWhole, this.hasFailed] = [undefined, false, false];
  }

  private seen(): Seen {
    const { is } = this.here.current();
    if (is === "signed out") return { is };
    // Signing in again would not help there, a reload does
    if (is === "too old") return { is: "failed" };
    if (is !== "signed in") return { is: "connecting" };
    if (this.listed === undefined) return { is: this.hasFailed ? "failed" : "connecting" };
    for (const [id, board] of [...this.live]) {
      // At once: somebody may be let in again, and then it has to be asked for anew
      if (isGone(board.current())) this.leave(id);
    }
    const now = Date.now();
    const rows = this.listed
      .map((board) => this.live.get(board.id)?.current().data ?? board)
      .sort((one, other) => (one.updatedAt < other.updatedAt ? 1 : -1))
      .map((board) => this.rowOf(board, now));
    this.isWhole ||= this.people.haveCome;
    return this.isWhole ? { is: "there", rows, hasMore: this.hasMore } : { is: "connecting" };
  }

  private rowOf({ id, title, ownerId, acl, updatedAt }: Board, now: number): Row {
    const others = (acl ?? []).map(({ userId }) => userId).filter((one) => one !== this.userId);
    const named = others.length > NAMED ? others.slice(0, NAMED - 1) : others;
    const names = named.map((one) => this.people.nameOf(one));
    if (named.length < others.length) names.push(`${others.length - named.length} more`);
    const owner = ownerId === this.userId ? undefined : this.people.nameOf(ownerId);
    const company = companyOf(owner, names);
    const about = `${company}${company === "" ? "" : " · "}${ago(Date.parse(updatedAt), now)}`;
    const before = this.rows.get(id);
    if (before?.title === title && before.about === about) return before;
    const row = { id, title, about, owner, others: names };
    this.rows.set(id, row);
    return row;
  }
}
