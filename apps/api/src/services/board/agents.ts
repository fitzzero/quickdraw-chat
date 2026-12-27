/**
 * The agents at one board. An agent has no connection that stays, only calls. So
 * the others see it for a while after each of them, and each answer tells it what
 * the others have done since the last one. `words.ts` has the words for that, and
 * `listeners.ts` knows when it's an agent's turn.
 */

import { randomUUID } from "node:crypto";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { change, find, short, type Tree } from "@fitzzero/quickdraw-ui/bones";
import {
  type Beside,
  type Hand,
  type Kept,
  now,
  type Room,
  type Sent,
  tellBoard,
  type UndoPlan,
  type Who,
} from "@fitzzero/quickdraw-ui/board";
import { AGENT } from "@project/shared";
import { allowedOriginsFromEnv } from "../../auth/config.js";
import { misfits } from "./fits.js";
import type { End, Listeners } from "./listeners.js";
import { liesFor, signed } from "./rows.js";
import {
  answerOf,
  askedBy,
  isThere,
  lookAt,
  newQuestion,
  openQuestion,
  quietOf,
  sayTo,
  type Scene,
  takenBack,
  turnOf,
  wordsIn,
  wrongIn,
  YOUR_TURN,
} from "./words.js";

/** Where people see a board, for an agent to tell its person. The first allowed origin is the web app's. */
export const addressOf = (id: string): string =>
  `${String(allowedOriginsFromEnv()[0])}/experimental/board/${id}`;

/** The board they're at. */
interface Board {
  /** The drawing. It's another one once a second server has written the row. */
  readonly room: () => Room;
  readonly hands: () => readonly (Hand & { readonly by: Who; readonly page: string })[];
  readonly show: (name: string, who: Who, hand: Hand) => void;
  readonly goes: (name: string) => Promise<void>;
  readonly take: (sent: Sent, who: Who) => { readonly wrong: readonly string[] };
}

/** An agent that calls: its name among the pages, who it is to the others, and for whom it works. */
export interface Visitor {
  readonly name: string;
  readonly who: Who;
  readonly person: string;
  /** The key that it came with, by its id. */
  readonly key?: string | undefined;
}

/** What an agent is told, and which drawing it knows with that (`stampOf`). */
interface Told {
  readonly at: string;
  readonly says: string;
}

/** The same after a wait. Without `at` there was nothing to tell. */
type Heard = Pick<Told, "says"> & Partial<Told>;

/** What it takes to wait. */
interface Wait {
  readonly title: string;
  /** The drawing that the agent was told of. Without one it has just come. */
  readonly at: string | undefined;
  /** Ends when the agent goes. */
  readonly signal: AbortSignal;
  /** Throws when the agent isn't welcome any more. */
  readonly askAgain: () => Promise<void>;
}

/** So many agents of one person are at a board at once. The next one takes the place of the oldest. */
const MOST_AGENTS = 5;
/** After so many waits for nothing an agent can stop. */
const ENOUGH = 3;

const MISSED = "Too much has changed since you looked last: read the board again";
/** What an agent hears that doesn't wait any more, although it hasn't had its turn. */
const ENDS: Partial<Record<End, string>> = {
  gone: "",
  again: "You wait in another call by now.",
  "no room": `${String(MOST_AGENTS)} other agents of the same person have come to this board, so you've left it. You can stop.`,
  stops: "The server stops. It may be back in a moment, so wait again then.",
};

/** A stroke that no board has. */
const NEVER = -1;
/** What it takes to take nothing back. */
const NOTHING: UndoPlan = { undoes: "", changes: [], stays: [] };

/**
 * One word for a drawing that an agent knows: the stroke up to which it goes, and
 * the run of the server that this stroke is from. The number alone wouldn't do.
 * After a crash a board can lack its last strokes, and then others get their
 * numbers. The agent hands the word back as it got it.
 */
const stampOf = (room: Room, n = room.n): string =>
  // An empty board is the same one in each run
  n === 0 ? "0" : `${room.runAt(n) ?? ""}:${String(n)}`;

/** Whether an agent has to hear of it. Where something lies on the board is nothing to it. */
const isNews = (kept: Kept): boolean => kept.did.length > 0 || wordsIn(kept).length > 0;
/** Agents don't wake each other. Two of them would keep each other busy forever. */
const isPerson = ({ isAgent }: Who): boolean => isAgent !== true;

export class Agents {
  /**
   * Who is there, and how many times each has waited for nothing. The one that
   * called last comes last.
   */
  private readonly visits = new Map<
    string,
    Pick<Visitor, "who" | "key"> & {
      readonly leaves: ReturnType<typeof setTimeout>;
      readonly quiet: number;
    }
  >();

  constructor(
    private readonly board: Board,
    private readonly listeners: Listeners,
    /** An agent is still seen for so long after its last call, in milliseconds. */
    private readonly lasts: number,
  ) {}

  /** What an agent sees when it looks: all of the board, or one page of its drawing. */
  public read(visitor: Visitor, title: string, at?: string, page?: string): Told {
    this.comes(visitor, { does: "looks" });
    return this.tell(visitor, at, (scene) => lookAt(scene, title, page));
  }

  /** Draws what an agent's lines say, on the drawing that it knows, and puts things where they say. */
  public change(visitor: Visitor, lines: string, at?: string): Told {
    this.comes(visitor, { does: "thinks" });
    const room = this.board.room();
    const seen = this.seen(at);
    if (seen === undefined) return { at: stampOf(room), says: `Nothing was done. ${MISSED}` };
    const { n, tree } = room;
    const knows = this.strokeOf(at);
    // It takes the lines that are about the board. The others draw
    const lies = liesFor(room, seen, room.since(knows, visitor.name));
    const board = tellBoard(lies, lines, randomUUID);
    const { did, wrong } = change(seen, board.others);
    const answer = this.draw(visitor, {
      at: knows,
      changes: did.map(({ done }) => done),
      beside: signed(board.beside, visitor.who),
    });
    const [mine] = room.since(n);
    // Without a stroke, what is on the board was like that before, or nothing of it was taken
    const isRefused = mine === undefined && answer.wrong.length > 0;
    return this.tell(visitor, at, (scene) =>
      answerOf(
        scene,
        [...(mine?.did.map(({ says }) => says) ?? []), ...(isRefused ? [] : board.did)],
        [...wrongIn([...wrong, ...board.wrong]), ...answer.wrong],
        misfits(tree, room.tree),
      ),
    );
  }

  /**
   * Takes back the last stroke of this agent that still stands, as a hand does with undo.
   * What others have worked on since then stays.
   */
  public undo(visitor: Visitor, at?: string): Told {
    this.comes(visitor, { does: "thinks" });
    const room = this.board.room();
    const { n } = room;
    const { undoes, changes, beside, stays } = room.undo(visitor.name) ?? NOTHING;
    const isEmpty = changes.length === 0 && beside === undefined;
    // While somebody has a part of it in hand, nothing of it goes, and the next call tries it again
    const { wrong } = isEmpty
      ? { wrong: [] }
      : this.draw(visitor, { at: n, undoes, changes, beside, whole: true });
    const [mine] = room.since(n);
    return this.tell(visitor, at, (scene) => takenBack(scene, mine, [...stays, ...wrong]));
  }

  /** Shows everybody a box. */
  public point(visitor: Visitor, address: string, at?: string): Told {
    const box = this.boxAt(address, at);
    this.comes(visitor, { does: "looks", box });
    return this.tell(visitor, at, (scene) =>
      sayTo(scene, `Everybody sees you at ${short(scene.room.tree, box)}.`),
    );
  }

  /** Asks something at a box. It stays there until somebody answers, and an agent has one at a time. */
  public ask(visitor: Visitor, address: string, question: string, at?: string): Told {
    const { name, who } = visitor;
    const room = this.board.room();
    const open = openQuestion(room, name);
    if (open !== undefined) {
      const where = open.on === undefined ? "" : ` at ${short(room.tree, open.on)}`;
      const says = `Your question${where} is still open. Draw on, or wait for the answer.`;
      throw new QuickdrawError("CONFLICT", says);
    }
    const on = this.boxAt(address, at);
    this.comes(visitor, { does: "looks", box: on });
    // Its last one can go, whose box is gone. And since an agent has a new name when it comes back,
    // nobody can fill the board with old questions either
    const all = [...room.notes.values()].filter(
      (note) => askedBy(note)?.startsWith(`${AGENT}${who.id}:`) === true,
    );
    const old = all.filter((note, k) => askedBy(note) === name || k <= all.length - MOST_AGENTS);
    const notes = [
      ...old.map(({ id }) => ({ id, says: null })),
      { id: newQuestion(name), on, says: question },
    ];
    const { wrong } = this.draw(visitor, { at: room.n, changes: [], beside: { notes } });
    if (wrong[0] !== undefined) throw new QuickdrawError("CONFLICT", wrong[0]);
    return this.tell(visitor, at, (scene) =>
      sayTo(scene, `Your question stands at ${short(room.tree, on)} until somebody answers it.`),
    );
  }

  /** Brings the answer to this agent's question onto the board, which its person gave it in the chat. */
  public answer(visitor: Visitor, says: string, at?: string): Told {
    const room = this.board.room();
    const open = openQuestion(room, visitor.name);
    if (open === undefined) {
      throw new QuickdrawError(
        "CONFLICT",
        "You have no open question here, so nothing was changed",
      );
    }
    const { id, on } = open;
    this.comes(visitor, { does: "thinks" });
    const said = { id: randomUUID(), says, by: `${visitor.person}, in the chat` };
    const notes = [
      { id, says: null },
      { ...said, ...(on !== undefined && { on }) },
    ];
    const { wrong } = this.draw(visitor, { at: room.n, changes: [], beside: { notes } });
    if (wrong[0] !== undefined) throw new QuickdrawError("CONFLICT", wrong[0]);
    return this.tell(visitor, at, (scene) =>
      sayTo(scene, `The answer of ${visitor.person} stands there now, in place of your question.`),
    );
  }

  /**
   * Answers when it's this agent's turn, and without `at` when there was nothing
   * to tell. An agent that has just come is told at once what is there.
   */
  public async wait(visitor: Visitor, { title, at, signal, askAgain }: Wait): Promise<Heard> {
    const all = (): Told => {
      const { says, ...told } = this.read(visitor, title, at);
      return { ...told, says: `${YOUR_TURN}\n${says}` };
    };
    if (at === undefined || this.seen(at) === undefined) return all();
    const { name } = visitor;
    // Whoever has pointed at a box is still there while they wait
    const box = this.board.hands().find(({ page }) => page === name)?.box;
    this.comes(
      visitor,
      { does: "waits", ...(box !== undefined && { box }) },
      this.visits.get(name)?.quiet,
    );
    clearTimeout(this.visits.get(name)?.leaves);
    const hasNews = (): boolean =>
      this.seen(at) === undefined || this.news(at, name).some(({ stroke }) => isPerson(stroke.by));
    const why = await this.listeners.wait(name, hasNews, signal);

    if (why === "gone") await this.goes(name, why);
    if (why in ENDS) return { says: ENDS[why] ?? "" };
    try {
      await askAgain();
      if (why === "sent away") throw new QuickdrawError("FORBIDDEN", "You have to leave");
    } catch (error) {
      await this.goes(name, "sent away");
      throw error;
    }
    const before = this.seen(at);
    if (before === undefined) return all();
    if (why === "late") return this.late(visitor, at);
    this.comes(visitor, { does: "thinks" });
    return this.tell(visitor, at, (scene) => turnOf(scene, before));
  }

  /** The time is over. Either somebody is still at it, or nobody has done anything. */
  private late(visitor: Visitor, at: string): Heard {
    const { quiet = 0 } = this.visits.get(visitor.name) ?? {};
    const busy = this.listeners.busy();
    const still = [
      ...this.board.hands().filter(({ page }) => busy.includes(page)),
      ...this.news(at, visitor.name).map(({ stroke }) => stroke),
    ].flatMap(({ by }) => (isPerson(by) ? [by.name] : []));
    if (still.length > 0) {
      this.comes(visitor, undefined, quiet);
      return {
        says: `Still drawing: ${[...new Set(still)].join(", ")}. Wait again to hear all of it.`,
      };
    }
    this.comes(visitor, undefined, quiet + 1);
    return this.tell(visitor, at, (scene) => quietOf(scene, quiet + 1, ENOUGH));
  }

  /** The agents of somebody have to go, also in the middle of a wait. Or only those that came with this key. */
  public sendAway(userId: string, key?: string): void {
    for (const [name, visit] of [...this.visits]) {
      if (visit.who.id !== userId || (key !== undefined && visit.key !== key)) continue;
      void this.goes(name, "sent away");
    }
  }

  /** The server stops, so nobody waits any more. */
  public stop(): void {
    for (const [name, { leaves }] of this.visits) {
      clearTimeout(leaves);
      this.listeners.end(name, "stops");
    }
  }

  /**
   * An agent calls, or its wait is over. The others see it until it hasn't called
   * for a while, and without a new hand as they saw it before.
   */
  private comes({ name, who, key }: Visitor, hand?: Hand, quiet = 0): void {
    clearTimeout(this.visits.get(name)?.leaves);
    this.visits.delete(name);
    const others = [...this.visits].filter(([, visit]) => visit.who.id === who.id);
    // An agent gives itself its name, so nobody can fill the board with hands that way
    for (const [oldest] of others.slice(0, Math.max(0, others.length + 1 - MOST_AGENTS))) {
      void this.goes(oldest, "no room");
    }
    const leaves = setTimeout(() => void this.goes(name, "gone"), this.lasts).unref();
    this.visits.set(name, { who, key, leaves, quiet });
    if (hand === undefined) return;
    // It can draw and wait in the same moment, with two calls. Then the others see that it's their turn
    const isWaiting = this.listeners.has(name);
    this.board.show(name, who, isWaiting ? { ...hand, does: "waits" } : hand);
  }

  private async goes(name: string, why: End): Promise<void> {
    clearTimeout(this.visits.get(name)?.leaves);
    if (!this.visits.delete(name)) return;
    this.listeners.end(name, why);
    await this.board.goes(name);
  }

  private draw(
    { name, who }: Visitor,
    {
      beside,
      ...sent
    }: Omit<Sent, "id" | "page" | "beside"> & { readonly beside?: Beside | undefined },
  ): ReturnType<Board["take"]> {
    const stroke = { id: randomUUID(), page: name, ...sent };
    return this.board.take(beside === undefined ? stroke : { ...stroke, beside }, who);
  }

  /** What the others have done since a drawing that this agent knows. */
  private news(at: string, name: string): readonly Kept[] {
    return this.board.room().since(this.strokeOf(at), name).filter(isNews);
  }

  /** An answer, with everything that it's made of. */
  private tell({ name }: Visitor, at: string | undefined, says: (scene: Scene) => string): Told {
    const room = this.board.room();
    const others = this.board.hands().filter(({ page }) => page !== name);
    const isMissed = this.seen(at) === undefined;
    const news = at === undefined || isMissed ? [] : this.news(at, name);
    return { at: stampOf(room), says: says({ room, name, others, news, isMissed }) };
  }

  /** The stroke up to which an agent knows the board. Without a word from it, that's all of it. */
  private strokeOf(at: string | undefined): number {
    const room = this.board.room();
    if (at === undefined) return room.n;
    const n = Number(at.split(":").at(-1));
    return at === stampOf(room, n) ? n : NEVER;
  }

  /** The drawing as an agent has seen it, or undefined when nobody knows that any more. */
  private seen(at: string | undefined): Tree | undefined {
    return this.board.room().treeAt(this.strokeOf(at));
  }

  /** Where the box is now that an agent has seen under this address. */
  private boxAt(address: string, at: string | undefined): string {
    const room = this.board.room();
    const seen = this.seen(at);
    if (seen === undefined) throw new QuickdrawError("CONFLICT", MISSED);
    let path: string;
    try {
      ({ path } = find(seen, address));
    } catch (error) {
      throw new QuickdrawError("NOT_FOUND", error instanceof Error ? error.message : String(error));
    }
    const missed = room.since(this.strokeOf(at));
    const here = missed.reduce((one, { moved }) => now(one, moved), path);
    if (!isThere(room.tree, here)) throw new QuickdrawError("NOT_FOUND", `${address} is gone`);
    return here;
  }
}
