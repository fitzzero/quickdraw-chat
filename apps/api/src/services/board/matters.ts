/**
 * The threads at a board as the server knows them, and the rows in which the database has
 * them. What happens there is in `talk.ts`.
 */

import type { Thread, Who, Word } from "@fitzzero/quickdraw-ui/board";
import type { Db } from "./database.js";
import { LONGEST, type Spot, whereIs } from "./pins.js";

/** An agent at the board, by its name among the pages, and who it is to the others. */
export interface Helper {
  readonly page: string;
  readonly who: Who;
}
/** A word, and which agent has said it. No two at a board have the same time (`when`). */
export interface Said extends Word {
  readonly page?: string;
}
/** What a thread points at. */
export interface Pointer {
  readonly n: number;
  readonly spot: Spot;
}
/** A thread as the server knows it. */
export interface Matter extends Pick<Thread, "id" | "title" | "by" | "count"> {
  /** Whose matter it is, */
  readonly helper?: Helper;
  /** and since when. */
  readonly given: number;
  /** An agent has heard everything up to then. */
  readonly heard: number;
  readonly isDone: boolean;
  readonly pins: readonly Pointer[];
  /** The last ones, the oldest first. */
  readonly words: readonly Said[];
}
/** The same as its rows say it. */
export interface Stored extends Omit<Matter, "pins"> {
  readonly pins: readonly { readonly n: number; readonly on: string | null }[];
  /** When something of it was changed last. */
  readonly changed: number;
}

/** A board has so many open threads at most, and keeps so many that are done. */
export const [MOST_OPEN, MOST_DONE] = [200, 100];
/** A thread has so many pins at most, and keeps so many words. */
export const [MOST_PINS, MOST_WORDS] = [99, 500];
/** So many words of each thread are in the server's memory, */
export const RECENT = 20;
/** and so many go to whoever opens one. */
const AT_FIRST = 200;

/** How much some threads have in them. */
interface Amount {
  readonly threads: number;
  readonly pins: number;
  readonly words: number;
  /** In all words and titles together. */
  readonly letters: number;
}
export function amountIn(matters: Iterable<Matter>): Amount {
  let [threads, pins, words, letters] = [0, 0, 0, 0];
  for (const { title, pins: its, words: last } of matters) {
    [threads, pins, words] = [threads + 1, pins + its.length, words + last.length];
    letters += last.reduce((sum, { says }) => sum + says.length, title.length);
  }
  return { threads, pins, words, letters };
}
/**
 * What that takes in memory, in bytes and roughly. A pin counts as if its address was as long as one can be,
 * because any stroke can make it longer.
 */
export const weightOf = ({ threads, pins, words, letters }: Amount): number =>
  600 * threads + (200 + 2 * LONGEST) * pins + 400 * words + 2.4 * letters;

/** A word for everybody. */
const wordOf = ({ page: _page, ...word }: Said): Word => word;

/** A thread for everybody. */
export function threadOf(matter: Matter): Thread {
  const { id, title, by, helper, pins, isDone, count, words } = matter;
  const last = words.at(-1);
  return {
    ...{ id, title, by, count },
    ...(helper && { with: helper.who }),
    pins: pins.map(({ n, spot }) => ({ n, ...("on" in spot && { on: spot.on }) })),
    ...(isDone && { isDone: true }),
    ...(last && { last: wordOf(last) }),
  };
}

/** Who has said or begun something. */
interface AuthorRow {
  readonly userId: string;
  readonly name: string;
  readonly isAgent: boolean;
}
const whoOf = ({ userId, name, isAgent }: AuthorRow): Who => ({
  ...{ id: userId, name },
  ...(isAgent && { isAgent: true as const }),
});
const authorOf = ({ id, name, isAgent }: Who): AuthorRow => ({
  ...{ userId: id, name, isAgent: isAgent === true },
});

/** An agent, by its name among the pages. That has its person in it: "agent:Ada's id:its own name". */
function helperOf(page: string, name: string | null): Helper {
  const [, id = ""] = page.split(":");
  return { page, who: { id, name: name ?? "An agent", isAgent: true } };
}

interface WordRow extends AuthorRow {
  readonly id: string;
  readonly threadId: string;
  readonly page: string | null;
  readonly says: string;
  readonly pins: number[];
  readonly asks: boolean;
  readonly createdAt: Date;
}
const saidOf = (row: WordRow): Said => ({
  ...{ id: row.id, thread: row.threadId, by: whoOf(row), says: row.says, pins: row.pins },
  ...(row.asks && { asks: true }),
  when: row.createdAt.getTime(),
  ...(row.page !== null && { page: row.page }),
});

/** Never is no time at all in a row, and 0 here. */
const timeOf = (row: Date | null): number => row?.getTime() ?? 0;
const rowOf = (time: number): Date | null => (time === 0 ? null : new Date(time));

/** The last words of a thread, for whoever opens it. */
export async function wordsIn(db: Db, boardId: string, threadId: string): Promise<Word[]> {
  const rows = await db.boardWord.findMany({
    where: { threadId, thread: { boardId } },
    orderBy: { createdAt: "desc" },
    take: AT_FIRST,
  });
  return rows.reverse().map((row) => wordOf(saidOf(row)));
}

/**
 * The last words of each thread at a board. Prisma would read all of them and cut them in its
 * own memory. This only reads what it needs, by the index.
 */
const recentWords = (db: Db, boardId: string): Promise<WordRow[]> =>
  db.$queryRaw<WordRow[]>`
    SELECT w."id", w."thread_id" AS "threadId", w."user_id" AS "userId", w."name",
      w."is_agent" AS "isAgent", w."page", w."says", w."pins", w."asks",
      w."created_at" AS "createdAt"
    FROM "board_threads" t
    CROSS JOIN LATERAL (
      SELECT * FROM "board_words" WHERE "thread_id" = t."id"
      ORDER BY "created_at" DESC LIMIT ${RECENT}
    ) w
    WHERE t."board_id" = ${boardId}
    ORDER BY w."created_at"`;

/** The threads of a board as they're stored. */
export async function readMatters(db: Db, boardId: string): Promise<Stored[]> {
  const threads = await db.boardThread.findMany({
    where: { boardId },
    orderBy: { updatedAt: "desc" },
    take: MOST_OPEN + MOST_DONE,
  });
  // Most boards have none
  if (threads.length === 0) return [];
  const [pins, rows] = await Promise.all([
    db.boardPin.findMany({
      where: { threadId: { in: threads.map(({ id }) => id) } },
      orderBy: { n: "asc" },
      take: threads.length * MOST_PINS,
    }),
    recentWords(db, boardId),
  ]);
  return threads.map(({ id, title, agent, agentName, isDone, count, updatedAt, ...row }) => ({
    ...{ id, title, by: whoOf(row), isDone, count },
    pins: pins.filter(({ threadId }) => threadId === id),
    ...(agent !== null && { helper: helperOf(agent, agentName) }),
    ...{ given: timeOf(row.given), heard: timeOf(row.heard), changed: updatedAt.getTime() },
    words: rows.filter(({ threadId }) => threadId === id).map(saidOf),
  }));
}

/** How many threads a board has, and when one of them was changed last. */
export async function lookAtMatters(
  db: Db,
  boardId: string,
): Promise<{ readonly count: number; readonly changed: number }> {
  const { _count: count, _max: last } = await db.boardThread.aggregate({
    where: { boardId },
    _count: true,
    _max: { updatedAt: true },
  });
  return { count, changed: timeOf(last.updatedAt) };
}

/** Stores a word, with the pins that came with it. A new thread begins with it. */
export function storeWord(
  db: Db,
  { id, thread, by, says, pins, asks, page, when }: Said,
  more: Pick<Matter, "title"> & {
    readonly board: string;
    readonly isNew: boolean;
    readonly fresh: readonly Pointer[];
  },
): Promise<void> {
  const { board, title, isNew, fresh } = more;
  const [author, at] = [authorOf(by), new Date(when)];
  return db.$transaction(async (tx) => {
    if (isNew) {
      const begun = { id: thread, boardId: board, title, ...author, count: 1, updatedAt: at };
      await tx.boardThread.create({ data: begun });
    } else {
      // Whoever says something about a matter that is done opens it again
      const data = { isDone: false, count: { increment: 1 }, updatedAt: at };
      await tx.boardThread.update({ where: { id: thread }, data });
    }
    if (fresh.length > 0) {
      const data = fresh.map(({ n, spot }) => ({ threadId: thread, n, on: whereIs(spot) }));
      await tx.boardPin.createMany({ data });
    }
    await tx.boardWord.create({
      data: {
        ...{ id, threadId: thread, ...author, page: page ?? null },
        ...{ says, pins: [...pins], asks: asks === true, createdAt: at },
      },
    });
  });
}

/** Whether this word is stored already. */
export async function isStored(
  db: Db,
  { id, thread, by }: Pick<Said, "id" | "thread" | "by">,
): Promise<boolean> {
  return (await db.boardWord.count({ where: { id, threadId: thread, userId: by.id } })) > 0;
}

/** Lets go of the oldest words of a thread, if it has more than it keeps. */
export async function shorten(db: Db, threadId: string): Promise<void> {
  const [last] = await db.boardWord.findMany({
    where: { threadId },
    orderBy: { createdAt: "desc" },
    skip: MOST_WORDS,
    take: 1,
    select: { createdAt: true },
  });
  if (last === undefined) return;
  await db.boardWord.deleteMany({ where: { threadId, createdAt: { lte: last.createdAt } } });
}

/** Stores whose matter these threads are, and what an agent has heard there. */
export function storeHelpers(db: Db, matters: readonly Matter[], at: number): Promise<void> {
  return db.$transaction(async (tx) => {
    for (const { id, helper, given, heard } of matters) {
      await tx.boardThread.updateMany({
        where: { id },
        data: {
          ...{ agent: helper?.page ?? null, agentName: helper?.who.name ?? null },
          ...{ given: rowOf(given), heard: rowOf(heard), updatedAt: new Date(at) },
        },
      });
    }
  });
}

/** Stores where the pins of these threads stand. */
export function storePins(db: Db, matters: readonly Matter[]): Promise<void> {
  return db.$transaction(async (tx) => {
    for (const { id, pins } of matters) {
      // Only those that are known here: another server may have added one a moment ago
      const known = { threadId: id, n: { lte: pins.length } };
      const { count } = await tx.boardPin.deleteMany({ where: known });
      // The thread can have gone meanwhile, with the account of whoever has begun it
      if (count === 0) continue;
      await tx.boardPin.createMany({
        data: pins.map(({ n, spot }) => ({ threadId: id, n, on: whereIs(spot) ?? null })),
      });
    }
  });
}
