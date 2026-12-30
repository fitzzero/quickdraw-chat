/**
 * What people and agents say to each other at one board, in threads beside the drawing.
 * Nothing of it is in the drawing, or in undo.
 *
 * - **A word is stored before it's answered.** The open board has the threads in its memory
 *   as well, because an agent's answer can't wait for the database (`inTurn` in `rooms.ts`).
 * - **Everything that happens here has a time of its own.** So with a single number, an agent
 *   says up to where it has heard everything.
 * - **A thread points at boxes, with numbers that never change.** A pin follows its box with
 *   each stroke (`Room.follow`), and is stored with the drawing.
 * - **Each thread is the matter of one agent** (`helper.ts`). Only that one is told what
 *   somebody says there (`told.ts`).
 */

import { randomUUID } from "node:crypto";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { Room, Thread, Who } from "@fitzzero/quickdraw-ui/board";
import { boardContract } from "@project/shared";
import { qd } from "../../quickdraw.js";
import { createServiceLogger, errorMeta } from "../../utils/logger.js";
import { type Db, newQueue, type Row, waitForNewer } from "./database.js";
import { helperFor, type Here } from "./helper.js";
import {
  amountIn,
  isStored,
  lookAtMatters,
  type Matter,
  MOST_DONE,
  MOST_OPEN,
  MOST_PINS,
  MOST_WORDS,
  type Pointer,
  readMatters,
  RECENT,
  type Said,
  shorten,
  type Stored,
  storeHelpers,
  storePins,
  storeWord,
  threadOf,
  weightOf,
} from "./matters.js";
import { canMove, finderIn, LONGEST, nowAt, type Spot, whereIs, within } from "./pins.js";

export type { Here, Matter };

/** What somebody is about to say. */
interface Saying {
  /** The page's own, so a word that arrives twice is only said once. */
  readonly id: string;
  /** One that isn't there yet begins with this word. */
  readonly thread: string;
  readonly title?: string | undefined;
  readonly by: Who;
  /** The agent that says it, by its name among the pages. */
  readonly page?: string;
  readonly says: readonly Piece[];
  /** The other boxes that it's about. */
  readonly on?: readonly string[] | undefined;
  readonly asks?: true;
}

/** A piece of what somebody says: a text, or a box that it points at right there. */
export type Piece = string | { readonly on: string };

/** What a talk has to know about its board. */
interface Around {
  readonly room: () => Room;
  /** What the board's row has. */
  readonly row: () => Row;
  /** The agents who are there. */
  readonly agents: () => readonly Here[];
  /** Throws when there's no room for more of what this one says. */
  readonly refuseMore: (by: Who) => void;
  /** Somebody may have been told something. */
  readonly heard: () => void;
  /** An agent has so long to hear a word, in milliseconds. After that, it goes to one that waits. */
  readonly patience: number;
}

/** The most letters of a title that is only the first words. A page cuts them in the same way. */
const LONGEST_TITLE = 60;

const logger = createServiceLogger("boardService");
const stream = qd.stream(boardContract, "threads");

const nameOf = (path: string): string => path.split(".").at(-1) ?? path;

/** What somebody says, with the numbers of the boxes in it. One that has just gone is there by its name. */
const textOf = (says: Saying["says"], numbers: ReadonlyMap<string, number>): string =>
  says
    .map((one) => {
      if (typeof one === "string") return one;
      const n = numbers.get(one.on);
      return n === undefined ? nameOf(one.on) : `[${String(n)}]`;
    })
    .join("");

/** The first words of what somebody says, as a title. */
function titleOf(says: Saying["says"]): string {
  const all = says.map((one) => (typeof one === "string" ? one : nameOf(one.on))).join("");
  const [line = ""] = all.trim().split("\n");
  const words = line.replaceAll(/\s+/gu, " ").trim();
  const letters = Array.from(words);
  if (letters.length <= LONGEST_TITLE) return words;
  const cut = letters.slice(0, LONGEST_TITLE).join("");
  // Some languages have no room between words
  const space = cut.lastIndexOf(" ");
  return `${(space > LONGEST_TITLE / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** What somebody says, as everybody hears it. */
const wordFrom = (
  { id, thread, by, page, says, asks }: Saying,
  numbers: ReadonlyMap<string, number>,
  when: number,
): Said => ({
  ...{ id, thread, by, says: textOf(says, numbers), pins: [...new Set(numbers.values())], when },
  ...(asks && { asks }),
  ...(page !== undefined && { page }),
});

/** A thread in which nobody has said anything yet. */
const newMatter = (id: string, title: string, by: Who): Matter => ({
  ...{ id, title, by, count: 0, isDone: false, given: 0, heard: 0, pins: [], words: [] },
});

/** A thread with one more word. */
function after(matter: Matter, word: Said): Matter {
  const { count, words, helper } = matter;
  const { by, page } = word;
  return {
    ...{ ...matter, isDone: false },
    ...{ count: count + 1, words: [...words, word].slice(-RECENT) },
    // An agent that says something where nobody is on it, takes it
    ...(page !== undefined && helper === undefined && { helper: { page, who: by } }),
  };
}

/** Up to when an agent has heard everything there. What it was told a moment ago, it hasn't confirmed yet. */
function heardIn({ helper, given, heard }: Matter, here: readonly Here[]): number {
  const { told = 0 } = here.find(({ page }) => page === helper?.page) ?? {};
  return told < given ? heard : Math.max(heard, told);
}
/** The first word of a person there that no agent has heard. */
const unheardIn = (matter: Matter, here: readonly Here[]): Said | undefined => {
  const heard = heardIn(matter, here);
  const isNews = ({ when, by }: Said): boolean => when > heard && by.isAgent !== true;
  return matter.isDone ? undefined : matter.words.find(isNews);
};

export class Talk {
  private matters = new Map<string, Matter>();
  /** When something happened here last. */
  private newest = 0;
  /** The threads with a pin that has moved since they were stored. */
  private readonly moved = new Set<string>();
  /** Such threads are on their way into the database, which may still refuse them. */
  private isStoring = false;
  /** A word is on its way into the database. */
  private isSaying = false;
  /** Comes back for the next word that its agent takes too long to hear. */
  private timer: ReturnType<typeof setTimeout> | undefined;
  private isOver = false;
  /** A newer server has the board. */
  private isLetGo = false;
  private readonly inOrder = newQueue();
  /** What the threads take in memory, until one of them changes. */
  private weighed: number | undefined;

  constructor(
    private readonly board: string,
    private readonly db: Db,
    private readonly around: Around,
  ) {}

  /** Up to when somebody has heard everything who has just heard everything. */
  public get last(): number {
    return this.newest;
  }

  /** Whether the database knows all that was said, and where all pins stand. */
  public get isStored(): boolean {
    return this.moved.size === 0 && !this.isStoring && !this.isSaying;
  }

  /** What the threads take in memory, in bytes. */
  public get weight(): number {
    this.weighed ??= weightOf(amountIn(this.matters.values()));
    return this.weighed;
  }

  /** All threads, for whoever comes. */
  public threads(): Thread[] {
    return this.all().map(threadOf);
  }

  /** All of them, the one with the newest word first. */
  public all(): Matter[] {
    const last = ({ words }: Matter): number => words.at(-1)?.when ?? 0;
    return [...this.matters.values()].sort((one, other) => last(other) - last(one));
  }

  /** Who has begun a thread. */
  public beganBy(thread: string): string | undefined {
    return this.matters.get(thread)?.by.id;
  }

  /** Reads the threads, with a drawing that was just read as well. */
  public load(): Promise<void> {
    return this.inOrder(() => this.read(() => new Map()));
  }

  /**
   * Takes over what has become of the threads elsewhere: on another server that has this board
   * open too, or when somebody's account was deleted.
   */
  public look(): Promise<void> {
    return this.inOrder(async () => {
      const { count, changed } = await lookAtMatters(this.db, this.board);
      const isSame = Math.min(count, MOST_OPEN + MOST_DONE) === this.matters.size;
      if (!isSame || changed > this.newest) await this.read(() => this.matters);
    });
  }

  private async read(known: () => ReadonlyMap<string, Matter>): Promise<void> {
    const stored = await readMatters(this.db, this.board);
    const [before, better] = [this.matters, known()];
    const spotOf = finderIn(this.around.room(), this.around.row());
    this.matters = new Map(
      stored.map((one) => [one.id, this.merged(one, better.get(one.id), spotOf)]),
    );
    this.weighed = undefined;
    this.newest = Math.max(this.newest, ...stored.map(({ changed }) => changed));
    const gone = [...before.keys()].filter((id) => !this.matters.has(id));
    this.tell([...this.threads(), ...gone.map((id) => ({ id, isGone: true as const }))]);
    this.settle();
    this.around.heard();
  }

  /** A thread as it's stored, with what this server knows better: where its pins are, and whose it is. */
  private merged(
    { changed: _changed, pins: rows, ...stored }: Stored,
    known: Matter | undefined,
    spotOf: (on: string | null) => Spot,
  ): Matter {
    const pins = rows.map(({ n, on }) => {
      const mine = known?.pins.find((pin) => pin.n === n);
      if (mine !== undefined) return mine;
      const spot = spotOf(on);
      if (on !== null && whereIs(spot) !== on) this.moved.add(stored.id);
      return { n, spot };
    });
    if (known === undefined || known.given < stored.given) return { ...stored, pins };
    const { helper: _helper, ...others } = stored;
    const { helper, given } = known;
    const heard = Math.max(known.heard, stored.heard);
    return { ...others, ...(helper && { helper }), given, heard, pins };
  }

  /** Somebody says something. It's answered once it's stored, and everybody hears it then. */
  public say({
    id = randomUUID(),
    thread = randomUUID(),
    ...saying
  }: Omit<Saying, "id" | "thread"> & {
    readonly id?: string | undefined;
    readonly thread?: string | undefined;
  }): Promise<Matter> {
    return this.inOrder(async () => {
      if (this.isLetGo) waitForNewer();
      const there = this.matters.get(thread);
      // It can arrive twice, when nobody has heard the first answer
      const known = there?.words.find((word) => word.id === id && word.by.id === saying.by.id);
      if (there !== undefined && known !== undefined) return there;
      if (there === undefined) this.refuseMore(saying.by);
      this.around.refuseMore(saying.by);
      this.isSaying = true;
      try {
        return await this.write({ id, thread, ...saying }, there);
      } catch (error) {
        return await this.find({ id, thread, by: saying.by }, error);
      } finally {
        this.isSaying = false;
        this.settle();
      }
    });
  }

  /**
   * The thread of a word that couldn't be stored, because it is already. It came so long ago that
   * nobody here knew it any more, or only the database's answer got lost.
   */
  private async find(word: Pick<Said, "id" | "thread" | "by">, error: unknown): Promise<Matter> {
    if (await isStored(this.db, word)) await this.read(() => this.matters);
    else throw error;
    const matter = this.matters.get(word.thread);
    if (matter === undefined) throw error;
    return matter;
  }

  private async write(saying: Saying, there: Matter | undefined): Promise<Matter> {
    const { thread, by, says } = saying;
    const { n: drawn } = this.around.room();
    const { fresh, numbers } = this.point(there?.pins ?? [], saying);
    const word = wordFrom(saying, numbers, this.next());
    const title = there?.title ?? saying.title ?? titleOf(says);
    const isNew = there === undefined;
    await storeWord(this.db, word, { board: this.board, title, isNew, fresh });

    // Meanwhile somebody can have drawn, and an agent can have gone
    const pins = this.followed(fresh, drawn);
    if (pins !== fresh) this.moved.add(thread);
    const now = this.matters.get(thread) ?? newMatter(thread, title, by);
    this.newest = word.when;
    const matter = this.handed(after({ ...now, pins: [...now.pins, ...pins] }, word));
    this.set([matter]);
    if (matter.helper?.page !== now.helper?.page) this.keep([matter]);
    this.around.heard();
    if (matter.count > MOST_WORDS) await shorten(this.db, thread);
    return matter;
  }

  /** Gives a thread another title, or says whether it's done. */
  public change(
    thread: string,
    to: { readonly title?: string | undefined; readonly isDone?: boolean | undefined },
  ): Promise<void> {
    return this.inOrder(async () => {
      if (this.isLetGo) waitForNewer();
      const there = this.matters.get(thread);
      if (there === undefined) throw new QuickdrawError("NOT_FOUND", "There's no such thread here");
      const { title = there.title, isDone = there.isDone } = to;
      const at = this.next();
      const data = { title, isDone, updatedAt: new Date(at) };
      await this.db.boardThread.update({ where: { id: thread }, data });
      this.newest = Math.max(this.newest, at);
      this.set([{ ...(this.matters.get(thread) ?? there), title, isDone }]);
      if (isDone) await this.forget();
      else this.settle();
    });
  }

  /** An agent calls, and has heard everything up to then. */
  public hears(page: string, known: number): void {
    const sure = [...this.matters.values()]
      .filter(({ helper, given }) => helper?.page === page && given <= known)
      .filter(({ heard, words }) => words.some(({ when }) => when > heard && when <= known))
      .map((matter) => ({ ...matter, heard: known }));
    for (const matter of sure) this.matters.set(matter.id, matter);
    this.keep(sure);
  }

  /** Agents have come or gone, or one waits. What no agent has heard goes to one who is there. */
  public settle(): void {
    // Once the word is there, this comes again. An agent that was told something before that
    // would believe that it knows the word already
    if (this.isSaying || this.isLetGo) return;
    const handed = [...this.matters.values()].flatMap((matter) => {
      const next = this.handed(matter);
      return next === matter ? [] : [next];
    });
    this.remind();
    if (handed.length === 0) return;
    this.set(handed);
    this.keep(handed);
    this.around.heard();
  }

  /** The server stops, so no word goes to anybody else. */
  public stop(): void {
    this.isOver = true;
    clearTimeout(this.timer);
  }

  /**
   * A newer server has the board, and with it the boxes at which the pins stand. What somebody said
   * here now, nobody would hear there. So nothing is said, and nothing about the threads is stored.
   */
  public letGo(): void {
    this.isLetGo = true;
    this.stop();
  }

  /** Looks again as soon as the next word has waited for its agent too long. */
  private remind(): void {
    clearTimeout(this.timer);
    const [now, here] = [Date.now(), this.around.agents()];
    const left = [...this.matters.values()].flatMap((matter) => {
      const { when = 0 } = unheardIn(matter, here) ?? {};
      return when + this.around.patience > now ? [when + this.around.patience - now] : [];
    });
    if (left.length === 0 || this.isOver) return;
    this.timer = setTimeout(
      () => {
        this.settle();
      },
      Math.min(...left),
    ).unref();
  }

  /** The thread, with another agent if it needs one. */
  private handed(matter: Matter): Matter {
    const here = this.around.agents();
    const word = unheardIn(matter, here);
    if (word === undefined) return matter;
    const { helper: had, ...others } = matter;
    const boxes = matter.pins.flatMap(({ spot }) => whereIs(spot) ?? []);
    // Nobody can see whether an agent still draws or never comes back
    const isLate = Date.now() - word.when >= this.around.patience;
    const waiting = isLate ? here.filter(({ isWaiting }) => isWaiting) : [];
    const able = waiting.length > 0 ? waiting : here;
    const helper = helperFor(boxes, had, able, this.around.room().since(0));
    if (helper?.page === had?.page) return matter;
    this.newest = this.next();
    const heard = heardIn(matter, here);
    return { ...others, ...(helper && { helper }), given: this.newest, heard };
  }

  /** Somebody has drawn since this stroke. The pins go along with their boxes. */
  public follow(n: number): void {
    const changed = [...this.matters.values()].flatMap((matter) => {
      const pins = this.followed(matter.pins, n);
      return pins === matter.pins ? [] : [{ ...matter, pins }];
    });
    for (const { id } of changed) this.moved.add(id);
    this.set(changed);
  }

  /** Where these pins are that were known at this stroke. The same ones come back when none has moved. */
  private followed(pins: readonly Pointer[], n: number): readonly Pointer[] {
    const room = this.around.room();
    if (!room.since(n).some(canMove)) return pins;
    const next = pins.map((pin) => ({ ...pin, spot: within(room.follow(pin.spot, n)) }));
    return JSON.stringify(next) === JSON.stringify(pins) ? pins : next;
  }

  /** Stores where the pins stand now. It goes with the drawing. */
  public store(): Promise<void> {
    return this.inOrder(async () => {
      const moved = [...this.moved].flatMap((id) => this.matters.get(id) ?? []);
      this.moved.clear();
      if (moved.length === 0) return;
      this.isStoring = true;
      try {
        await qd.run(() => storePins(this.db, moved), { detached: true });
      } catch (error) {
        for (const { id } of moved) this.moved.add(id);
        throw error;
      } finally {
        this.isStoring = false;
      }
    });
  }

  /** Stores whose matter these are. Nobody waits for that. */
  private keep(matters: readonly Matter[]): void {
    if (matters.length === 0 || this.isLetGo) return;
    const at = this.newest;
    const write = () => qd.run(() => storeHelpers(this.db, matters, at), { detached: true });
    this.inOrder(write).catch((error: unknown) => {
      logger.error("A thread wasn't stored", { board: this.board, error: errorMeta(error) });
    });
  }

  /** Keeps these, and everybody hears of them. */
  private set(matters: readonly Matter[]): void {
    for (const matter of matters) this.matters.set(matter.id, matter);
    this.weighed = undefined;
    this.tell(matters.map(threadOf));
  }

  private tell(news: Parameters<typeof stream.pushMany>[1]): void {
    if (news.length > 0) stream.pushMany(this.board, news);
  }

  /** A time for something that happens now. */
  private next(): number {
    return Math.max(this.newest + 1, Date.now());
  }

  private refuseMore({ isAgent }: Who): void {
    const open = [...this.matters.values()].filter(({ isDone }) => !isDone).length;
    if (open < MOST_OPEN) return;
    const what = isAgent === true ? "Say it in one that's there" : "Say first which ones are done";
    throw new QuickdrawError(
      "CONFLICT",
      `This board has ${String(MOST_OPEN)} open threads, and that's as many as it can have. ${what}.`,
    );
  }

  /** The pins that come with a word, and the number of each box that it means. The same box twice is one pin. */
  private point(
    pins: readonly Pointer[],
    { says, on = [] }: Saying,
  ): { fresh: Pointer[]; numbers: ReadonlyMap<string, number> } {
    const fresh: Pointer[] = [];
    const numbers = new Map<string, number>();
    const inside = says.flatMap((one) => (typeof one === "string" ? [] : [one.on]));
    for (const box of [...inside, ...on]) {
      const here = nowAt(this.around.room(), box);
      // One that has just gone, or stands too deep. The words still count
      if (here === undefined || here.length > LONGEST) continue;
      const all = [...pins, ...fresh];
      const known = all.find(({ spot }) => whereIs(spot) === here);
      if (known === undefined && all.length === MOST_PINS) {
        const most = `A thread points at ${String(MOST_PINS)} boxes at most`;
        throw new QuickdrawError("CONFLICT", `${most}. Begin another one for the rest.`);
      }
      const pin = known ?? { n: all.length + 1, spot: { on: here } };
      if (known === undefined) fresh.push(pin);
      numbers.set(box, pin.n);
    }
    return { fresh, numbers };
  }

  /** Lets go of the oldest threads that are done, when there are too many. */
  private async forget(): Promise<void> {
    const old = this.all()
      .filter(({ isDone }) => isDone)
      .slice(MOST_DONE)
      .map(({ id }) => id);
    if (old.length === 0) return;
    await this.db.boardThread.deleteMany({ where: { id: { in: old } } });
    for (const id of old) this.matters.delete(id);
    this.weighed = undefined;
    this.tell(old.map((id) => ({ id, isGone: true as const })));
  }
}
