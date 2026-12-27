// Who may come to a board, and what they may do there, live. It knows no page, as
// boards.ts, so a test runs it against the real server.
import type { AccessLevel, EntityOf } from "@fitzzero/quickdraw-core";
import {
  type EntitySnapshot,
  type Holding,
  type QuickdrawConnection,
  callData,
  holdEntity,
  holdStream,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import type { Who } from "@fitzzero/quickdraw-ui/board";
import { boardContract } from "@project/shared";
import { People } from "../people";

type Board = EntityOf<typeof boardContract>;

/** What somebody may do: only look, draw, or let others in as well. */
export type May = "look" | "draw" | "share";
const LEVELS = { look: "Read", draw: "Moderate", share: "Admin" } as const;
const mayOf = (level: AccessLevel): May =>
  level === "Admin" ? "share" : level === "Moderate" ? "draw" : "look";

/** Somebody on the list. It stays the same object as long as it says the same. */
export interface Person {
  readonly id: string;
  readonly name: string;
  readonly may: May;
  /** Nobody changes the owner here, or themselves. */
  readonly is: "owner" | "me" | "guest";
}

export class Shares {
  private known = new Map<string, Person>();
  /** Every name was there once. Until then nobody is shown, or the list would change at once. */
  private isWhole = false;

  constructor(
    private readonly connection: QuickdrawConnection,
    private readonly board: string,
  ) {}

  /**
   * `show` hears who is on the list, now and whenever that changes: the owner first. It
   * hears nothing as long as nobody knows. Answers with how to stop.
   */
  public follow(show: (people: readonly Person[]) => void): () => void {
    const store = liveStoreOf(this.connection);
    this.isWhole = false;
    let [isDue, isOver] = [false, false];
    const tell = (): void => {
      if (isDue) return;
      isDue = true;
      queueMicrotask(() => {
        isDue = false;
        if (isOver) return;
        const list = this.listOf(row, people);
        this.isWhole ||= list.length > 0 && people.haveCome;
        if (this.isWhole) show(list);
      });
    };
    const people = new People(store, tell);
    const row = holdEntity(store, { contract: boardContract, id: this.board }, tell);
    tell();
    return () => {
      isOver = true;
      row.release();
      people.release();
    };
  }

  private listOf(row: Holding<EntitySnapshot<Board>>, people: People): readonly Person[] {
    const board = row.current().data;
    if (!board) return [];
    const me = this.connection.getState().hello?.userId;
    const all = [
      { id: board.ownerId, may: "share", is: "owner" } as const,
      ...(board.acl ?? []).map(({ userId, level }) => ({
        id: userId,
        may: mayOf(level),
        is: userId === me ? ("me" as const) : ("guest" as const),
      })),
    ];
    const list = all.map(({ id, may, is }) => {
      const [name, before] = [people.nameOf(id), this.known.get(id)];
      const isSame = before?.name === name && before.may === may && before.is === is;
      return isSame ? before : { id, name, may, is };
    });
    this.known = new Map(list.map((person) => [person.id, person]));
    return list;
  }

  /** Whoever has this name may draw from now on. */
  public async add(name: string): Promise<void> {
    await this.call("shareByName", { name, level: LEVELS.draw });
  }

  public async change(id: string, may: May): Promise<void> {
    await this.call("setLevel", { userId: id, level: LEVELS[may] });
  }

  /** They don't see the board any more. */
  public async takeOff(id: string): Promise<void> {
    await this.call("unshare", { userId: id });
  }

  /**
   * `show` hears who is at the door, now and whenever that changes: nobody, as long as
   * there's no connection over which one could let them in. Answers with how to stop.
   */
  public atDoor(show: (people: readonly Who[]) => void): () => void {
    const end = this.connection.subscribe(() => {
      if (this.connection.getState().status !== "connected") show([]);
    });
    const feed = holdStream(
      liveStoreOf(this.connection),
      { contract: boardContract, stream: "knocks", scope: this.board, max: 1 },
      ({ items, error }) => {
        show(error === null ? (items.at(-1)?.people ?? []) : []);
      },
    );
    return () => {
      end();
      feed.release();
      show([]);
    };
  }

  /** Somebody at the door comes in. */
  public async letIn(id: string, may: May): Promise<void> {
    await this.call("share", { userId: id, level: LEVELS[may] });
  }

  /** They stay outside, and nobody tells them. */
  public async turnAway(id: string): Promise<void> {
    await this.call("turnAway", { userId: id });
  }

  private async call(
    method: "share" | "shareByName" | "setLevel" | "turnAway" | "unshare",
    input: object,
  ): Promise<void> {
    const service = boardContract.name;
    const all = { id: this.board, ...input };
    await callData(this.connection, { service, method, kind: "mutation", input: all });
  }
}
