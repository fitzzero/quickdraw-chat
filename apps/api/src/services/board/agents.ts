/**
 * The agents at one board. An agent has no connection that stays, only calls. So
 * the others see it for a while after each of them, and each answer tells it what
 * the others have done since the last one. `words.ts` and `told.ts` have the words
 * for that, and `listeners.ts` knows when it's an agent's turn.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { change, find, type Tree } from "@fitzzero/quickdraw-ui/bones";
import type { Hand, Kept, Room, Sent, Who } from "@fitzzero/quickdraw-ui/board";
import { NEWER_STARTS } from "./database.js";
import type { End, Listeners } from "./listeners.js";
import { drawLines, type Pen, takeBack } from "./pen.js";
import { drawingAt, hereSince } from "./pins.js";
import type { Here, Matter, Piece, Talk } from "./talk.js";
import {
  askedWith,
  boxesIn,
  broughtIn,
  type Ear,
  isTold,
  type Named,
  namesFor,
  newsFor,
  openQuestion,
  saidIn,
  threadFor,
  threadsIn,
  toldTo,
} from "./told.js";
import {
  lookAt,
  pointsAt,
  quietOf,
  sayTo,
  type Scene,
  stillAt,
  turnOf,
  wordsIn,
  YOUR_TURN,
} from "./words.js";

/** The board they're at. */
interface Board {
  /** The drawing. It's another one once a second server has written the row. */
  readonly room: () => Room;
  readonly hands: () => readonly (Hand & { readonly by: Who; readonly page: string })[];
  readonly show: (name: string, who: Who, hand: Hand) => void;
  readonly goes: (name: string) => Promise<void>;
  readonly take: (sent: Sent, who: Who) => { readonly wrong: readonly string[] };
  /** Whether somebody may draw here, and not only look. */
  readonly mayDraw: (userId: string) => boolean;
  /** What is said beside the drawing. */
  readonly talk: () => Pick<Talk, "all" | "last" | "say" | "hears" | "settle">;
}

/** An agent that calls: its name among the pages, who it is to the others, and for whom it works. */
export interface Visitor {
  readonly name: string;
  readonly who: Who;
  readonly person: string;
  /** Its person may draw, and not only look. */
  readonly canDraw: boolean;
  /** The key that it came with, by its id. */
  readonly key?: string | undefined;
}

/** What an agent is told, and what it knows with that (`markOf`). */
interface Told {
  readonly at: string;
  readonly says: string;
}

/** The same after a wait. Without `at` there was nothing to tell. */
type Heard = Pick<Told, "says"> & Partial<Told>;

/** What an agent wants to say. */
interface Speech {
  readonly says: string;
  /** In which thread, by its title. */
  readonly in?: string | undefined;
  /** What it's about, by the address that the agent knows. */
  readonly box?: string | undefined;
  readonly asks?: true;
}

/** An agent that is there. */
interface Visit extends Pick<Visitor, "who" | "key" | "canDraw"> {
  readonly leaves: ReturnType<typeof setTimeout>;
  /** Up to when it was told what somebody has said to it, */
  readonly told: number;
  /** and in which threads, as long as it has neither drawn nor said anything about that. The last one comes last. */
  readonly asked: readonly string[];
  /** How many times it has waited for nothing, */
  readonly quiet: number;
  /** and since when it only waits. */
  readonly since: number;
}

/** What it takes to wait. */
interface Wait {
  readonly title: string;
  /** What the agent was told until now. Without it, it has just come. */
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
const WAIT_AGAIN = "Once you're done, wait again, or you won't hear what they say next.";
/** What an agent hears that doesn't wait any more, although it hasn't had its turn. */
const ENDS: Partial<Record<End, string>> = {
  gone: "",
  again: "You wait in another call by now.",
  "no room": `${String(MOST_AGENTS)} other agents of the same person have come to this board, so you've left it. You can stop.`,
  newer: NEWER_STARTS,
  stops: "The server stops. It may be back in a moment, so wait again then.",
};

/** A stroke that no board has. */
const NEVER = -1;

/**
 * One word for a drawing that an agent knows: the stroke up to which it goes, and
 * the run of the server that this stroke is from. The number alone wouldn't do.
 * After a crash a board can lack its last strokes, and then others get their
 * numbers. The agent hands the word back as it got it.
 */
const stampOf = (room: Room, n = room.n): string =>
  // An empty board is the same one in each run
  n === 0 ? "0" : `${room.runAt(n) ?? ""}:${String(n)}`;

/** All that an agent knows: the drawing, and up to when it has heard what was said. */
const markOf = (room: Room, heard: number): string => `${stampOf(room)} ${String(heard)}`;
/** Nothing is drawn yet, and nobody has said anything. */
export const NOTHING_YET = "0 0";
/** The drawing in a mark. Without one, the agent has just come. */
const drawingIn = (mark = ""): string => mark.split(" ")[0] ?? "";
function heardIn(mark = ""): number | undefined {
  const heard = Number(mark.split(" ")[1]);
  return Number.isNaN(heard) ? undefined : heard;
}
/** What an agent knows that hears of a stroke twice, but no word: this drawing, and the words up to the last mark. */
export const knownFrom = (mark: string | undefined, last = mark): string | undefined =>
  last === undefined
    ? undefined
    : `${drawingIn(mark)} ${String(heardIn(last) ?? heardIn(mark) ?? 0)}`;

/** Whether an agent has to hear of it. Where something lies on the board is nothing to it. */
const isNews = (kept: Kept): boolean => kept.did.length > 0 || wordsIn(kept).length > 0;
/** Agents don't wake each other. Two of them would keep each other busy forever. */
const isPerson = ({ isAgent }: Who): boolean => isAgent !== true;

export class Agents {
  /** Who is there. The one that called last comes last. */
  private readonly visits = new Map<string, Visit>();

  constructor(
    private readonly board: Board,
    private readonly listeners: Listeners,
    /** An agent is still seen for so long after its last call, in milliseconds. */
    private readonly lasts: number,
  ) {}

  /** What an agent sees when it looks: all of the board, or one page of its drawing. */
  public read(visitor: Visitor, title: string, at?: string, page?: string): Told {
    this.comes(visitor, at, { does: "looks" });
    const threads = threadsIn(this.ear(visitor.name, at));
    return this.tell(visitor, at, (scene) => lookAt(scene, title, { page, threads }));
  }

  /** Draws what an agent's lines say, on the drawing that it knows, and puts things where they say. */
  public change(visitor: Visitor, lines: string, at?: string): Told {
    this.comes(visitor, at, { does: "thinks" });
    const seen = this.seen(at);
    if (seen === undefined) return this.tell(visitor, at, () => `Nothing was done. ${MISSED}`);
    const knows = { at: this.strokeOf(at), seen };
    const says = this.draws(visitor, (pen) => drawLines(pen, lines, knows));
    return this.did(visitor, at, says);
  }

  /**
   * Takes back the last stroke of this agent that still stands. What others have worked
   * on since then stays.
   */
  public undo(visitor: Visitor, at?: string): Told {
    this.comes(visitor, at, { does: "thinks" });
    return this.did(visitor, at, this.draws(visitor, takeBack));
  }

  /** Shows everybody a box. */
  public point(visitor: Visitor, address: string, at?: string): Told {
    const box = this.boxAt(address, at);
    this.comes(visitor, at, { does: "looks", box });
    return this.tell(visitor, at, (scene) => pointsAt(scene, box));
  }

  /**
   * Says something in a thread beside the drawing, or asks it. An address in brackets points
   * at its box there.
   */
  public async say(visitor: Visitor, speech: Speech, at?: string): Promise<Told> {
    const { name, who } = visitor;
    const { says, box, asks, in: title } = speech;
    const named = threadFor(this.ear(name, at), title);
    // Whoever was asked something answers that first, whatever they call it
    const there = named ?? this.askedIn(name);
    const open = there && openQuestion(there, name);
    if (asks === true && open !== undefined) {
      const still = `Your question ${JSON.stringify(open.says)} there is still open`;
      throw new QuickdrawError("CONFLICT", `${still}. Draw on, or wait for the answer.`);
    }
    const pieces = this.piecesOf(says, there?.pins.map(({ n }) => n) ?? [], at);
    const on = box === undefined ? [] : [this.boxAt(box, at)];
    const [first] = [...pieces.flatMap((one) => (typeof one === "string" ? [] : [one.on])), ...on];
    this.comes(visitor, at, { does: "looks", ...(first !== undefined && { box: first }) });
    const matter = await this.board.talk().say({
      ...{ thread: there?.id, title, by: who, page: name, says: pieces, on },
      ...(asks && { asks }),
    });
    this.answers(visitor, matter.id);
    const isElsewhere = named === undefined && there !== undefined;
    const how = asks === true ? "asks" : isElsewhere ? "answers" : there ? "goes on" : "begins";
    return this.did(visitor, at, (scene) => sayTo(scene, saidIn(scene.room.tree, matter, how)));
  }

  /** Brings the answer to this agent's last question to the board, which its person gave it in the chat. */
  public async answer(visitor: Visitor, says: string, at?: string): Promise<Told> {
    const { name, who, person } = visitor;
    const talk = this.board.talk();
    const [open] = talk
      .all()
      .flatMap((matter) => openQuestion(matter, name) ?? [])
      .sort((one, other) => other.when - one.when);
    if (open === undefined) {
      throw new QuickdrawError("CONFLICT", "You have no open question here, so nothing was said");
    }
    this.comes(visitor, at, { does: "thinks" });
    const by = { id: who.id, name: `${person}, in the chat` };
    const { title, words } = await talk.say({ thread: open.thread, by, says: [says] });
    const said = broughtIn(person, title);
    return this.tell(visitor, at, (scene) => sayTo(scene, said), words.at(-1)?.id);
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
    if (drawingIn(at) === "" || this.seen(at) === undefined) return all();
    const { name } = visitor;
    // Whoever has pointed at a box is still there while they wait
    const box = this.board.hands().find(({ page }) => page === name)?.box;
    const hand = { does: "waits", ...(box !== undefined && { box }) } as const;
    this.comes(visitor, at, hand, this.visits.get(name));
    clearTimeout(this.visits.get(name)?.leaves);
    const isDrawn = (): boolean =>
      this.seen(at) === undefined || this.news(at, name).some(({ stroke }) => isPerson(stroke.by));
    const news = { isTold: () => isTold(this.ear(name, at)), isDrawn };
    const waits = this.listeners.wait(name, news, signal);
    // Another agent may have a word for too long without hearing it
    this.board.talk().settle();
    const why = await waits;

    if (why === "gone") await this.goes(name, why);
    if (why in ENDS) return { says: ENDS[why] ?? "" };
    try {
      await askAgain();
      if (why === "sent away") throw new QuickdrawError("FORBIDDEN", "You have to leave");
    } catch (error) {
      await this.goes(name, "sent away");
      throw error;
    }
    const seen = this.seen(at);
    if (seen === undefined) return all();
    if (why === "late") return this.late(visitor, at);
    const boxes = boxesIn(newsFor(this.ear(name, at)));
    this.comes(visitor, at, { does: "thinks" });
    return this.tell(visitor, at, (scene) => turnOf(scene, seen, boxes));
  }

  /** The time is over. Either somebody is still at it, or nobody has done anything. */
  private late(visitor: Visitor, at: string | undefined): Heard {
    const { quiet = 0, since = Date.now() } = this.visits.get(visitor.name) ?? {};
    const busy = this.listeners.busy();
    const still = [
      ...this.board.hands().filter(({ page }) => busy.includes(page)),
      ...this.news(at, visitor.name).map(({ stroke }) => stroke),
    ].flatMap(({ by }) => (isPerson(by) ? [by] : []));
    if (still.length > 0) {
      this.comes(visitor, at, undefined, { quiet, since });
      return { says: stillAt(this.namedTo(visitor.name), still) };
    }
    this.comes(visitor, at, undefined, { quiet: quiet + 1, since });
    return this.tell(visitor, at, (scene) => quietOf(scene, quiet + 1, ENOUGH));
  }

  /** Those who are there, for whoever has a matter for one of them. */
  public here(): Here[] {
    return [...this.visits].map(([page, { who, canDraw, told, since }]) => ({
      ...{ page, who, canDraw, told, since },
      isWaiting: this.listeners.has(page),
    }));
  }

  /** The agents of somebody have to go, also in the middle of a wait. Or only those that came with this key. */
  public sendAway(userId: string, key?: string): void {
    for (const [name, visit] of [...this.visits]) {
      if (visit.who.id !== userId || (key !== undefined && visit.key !== key)) continue;
      void this.goes(name, "sent away");
    }
  }

  /** A newer server has the board. An agent finds that one with its next call, so here they all go. */
  public letGo(): void {
    for (const name of [...this.visits.keys()]) void this.goes(name, "newer");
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
   * for a while, and without a new hand as they saw it before. One that only waits
   * has done so since it did something else last.
   */
  private comes(
    { name, who, key, canDraw }: Visitor,
    at: string | undefined,
    hand?: Hand,
    { quiet, since }: Pick<Visit, "quiet" | "since"> = { quiet: 0, since: Date.now() },
  ): void {
    const before = this.visits.get(name);
    clearTimeout(before?.leaves);
    this.visits.delete(name);
    const others = [...this.visits].filter(([, visit]) => visit.who.id === who.id);
    // An agent gives itself its name, so nobody can fill the board with hands that way
    for (const [oldest] of others.slice(0, Math.max(0, others.length + 1 - MOST_AGENTS))) {
      void this.goes(oldest, "no room");
    }
    const leaves = setTimeout(() => void this.goes(name, "gone"), this.lasts).unref();
    const { told, asked } = before ?? { told: 0, asked: [] };
    this.visits.set(name, { who, key, canDraw, leaves, told, asked, quiet, since });
    const talk = this.board.talk();
    talk.hears(name, heardIn(at) ?? 0);
    // It gets what somebody has said while nobody was there
    if (before === undefined) talk.settle();
    if (hand === undefined) return;
    // It can draw and wait in the same moment, with two calls. Then the others see that it's their turn
    const isWaiting = this.listeners.has(name);
    this.board.show(name, who, isWaiting ? { ...hand, does: "waits" } : hand);
  }

  private async goes(name: string, why: End): Promise<void> {
    const visit = this.visits.get(name);
    if (visit === undefined) return;
    clearTimeout(visit.leaves);
    this.visits.delete(name);
    this.listeners.end(name, why);
    const talk = this.board.talk();
    // What it was told is still its matter, since a drawing can take it longer than this.
    // What it hasn't heard yet goes to another one
    talk.hears(name, visit.told);
    talk.settle();
    await this.board.goes(name);
  }

  /** Lets an agent draw. Only a stroke that the board has taken is an answer to what it was told. */
  private draws(visitor: Visitor, stroke: (pen: Pen) => (scene: Scene) => string) {
    const { n } = this.board.room();
    const says = stroke(this.penOf(visitor));
    if (this.board.room().n > n) this.answers(visitor);
    return says;
  }

  /** An agent has drawn something, or said something in this thread. So it has answered what it was told there. */
  private answers({ name }: Visitor, thread?: string): void {
    const visit = this.visits.get(name);
    if (visit === undefined) return;
    const asked = visit.asked.filter((one) => thread !== undefined && one !== thread);
    this.visits.set(name, { ...visit, asked });
  }

  /** Where somebody has told it something that it hasn't answered yet. */
  private askedIn(name: string): Matter | undefined {
    const last = this.visits.get(name)?.asked.at(-1);
    return this.board
      .talk()
      .all()
      .find(({ id }) => id === last);
  }

  private penOf({ name, who }: Visitor): Pen {
    return { room: this.board.room(), name, who, take: this.board.take };
  }

  /** What the others have done since a drawing that this agent knows. */
  private news(at: string | undefined, name: string): readonly Kept[] {
    return this.board.room().since(this.strokeOf(at), name).filter(isNews);
  }

  /** What an agent has to go by when it hears of the threads. */
  private ear(name: string, at: string | undefined): Ear {
    const matters = this.board.talk().all();
    const named = this.namedTo(name);
    return { tree: this.board.room().tree, matters, name, named, known: heardIn(at) };
  }

  /** How this agent hears who somebody is. Its name among the pages has its person in it. */
  private namedTo(name: string): Named {
    return namesFor(name.split(":")[1] ?? "", this.board.mayDraw);
  }

  /** The answer to an agent that has done something. Some leave with that, and whoever is there has more to say. */
  private did(visitor: Visitor, at: string | undefined, says: (scene: Scene) => string): Told {
    return this.tell(visitor, at, (scene) => {
      const isAnybodyThere = scene.others.some(({ by }) => isPerson(by));
      return `${says(scene)}${isAnybodyThere ? `\n${WAIT_AGAIN}` : ""}`;
    });
  }

  /** An answer, with everything that it's made of. What somebody has told this agent comes first. */
  private tell(
    { name }: Visitor,
    at: string | undefined,
    says: (scene: Scene) => string,
    brought?: string,
  ): Told {
    const room = this.board.room();
    const others = this.board.hands().filter(({ page }) => page !== name);
    const isMissed = this.seen(at) === undefined;
    const news = isMissed ? [] : this.news(at, name);
    const ear = { ...this.ear(name, at), brought };
    const lines = [...toldTo(ear), says({ room, others, news, isMissed, named: ear.named })];
    const { last } = this.board.talk();
    const visit = this.visits.get(name);
    if (visit !== undefined) {
      this.visits.set(name, { ...visit, told: last, asked: askedWith(visit.asked, newsFor(ear)) });
    }
    return { at: markOf(room, last), says: lines.join("\n") };
  }

  /** The stroke up to which an agent knows the board. Without a word from it, that's all of it. */
  private strokeOf(at: string | undefined): number {
    const room = this.board.room();
    const stamp = drawingIn(at);
    if (stamp === "") return room.n;
    const n = Number(stamp.split(":").at(-1));
    return stamp === stampOf(room, n) ? n : NEVER;
  }

  /** The drawing as an agent has seen it, or undefined when nobody knows that any more. */
  private seen(at: string | undefined): Tree | undefined {
    return drawingAt(this.board.room(), this.strokeOf(at));
  }

  /** Where the box is now that an agent has seen under this address. */
  private boxAt(address: string, at: string | undefined): string {
    const room = this.board.room();
    const seen = this.seen(at);
    if (seen === undefined) throw new QuickdrawError("CONFLICT", MISSED);
    let path: string;
    try {
      ({ path } = find(seen, address));
    } catch {
      // The lines that draw know what is close to it
      const [wrong] = change(seen, `remove ${address}`).wrong;
      const why = wrong?.what ?? `no box is called ${JSON.stringify(address)}`;
      throw new QuickdrawError("NOT_FOUND", why);
    }
    const here = hereSince(room, path, this.strokeOf(at));
    if (here === undefined) throw new QuickdrawError("NOT_FOUND", `${address} is gone`);
    return here;
  }

  /** What an agent says, in pieces: the text, and each box that it points at with an address in brackets. */
  private piecesOf(says: string, pins: readonly number[], at: string | undefined): Piece[] {
    return says.split(/(\[[^[\]]+\])/u).map((piece) => {
      const [, address] = /^\[(.+)\]$/u.exec(piece) ?? [];
      if (address === undefined) return piece;
      if (!/^\d+$/u.test(address)) return { on: this.boxAt(address, at) };
      if (pins.includes(Number(address))) return piece;
      const why = `This thread has no pin ${address}. Point at a box with its address`;
      throw new QuickdrawError("NOT_FOUND", why);
    });
  }
}
