/**
 * The threads at a board, for a page. They come by the stream `threads`, and each new word
 * comes with its thread. What was said before is read once the stream is there, so no word
 * gets lost in between. After a break, both happen again. `BoardWire` has the connection.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { isUnknownOutcome } from "@fitzzero/quickdraw-core/client/core";
import type { Talk, Thread, Word } from "@fitzzero/quickdraw-ui/board";
import type { z } from "zod";
import type { threadNewsSchema } from "./contracts/board.js";

/** A thread that is new or has changed, or one that has gone. */
export type ThreadNews = z.infer<typeof threadNewsSchema>;

/**
 * Calls the server about the board. It rejects when there's no connection, or waits for one so
 * many milliseconds.
 */
type Call = <T>(
  kind: "query" | "mutation",
  method: string,
  input: object,
  waits?: number,
) => Promise<T>;

/** Somebody who has a thread open. */
interface Reader {
  readonly thread: string;
  readonly heard: (words: readonly Word[]) => void;
  /** The words that they know, by their ids. Without them, they have heard nothing yet. */
  known?: ReadonlySet<string>;
  /** What came while the words before are still read. */
  early?: readonly Word[];
}

/** After an error, a thread is read again so many milliseconds later. */
const AGAIN = 1_000;
/**
 * So long a word waits for the connection, in milliseconds. During a deploy there's none for a
 * few seconds. After that, whoever has written the word says whether it should still go.
 */
const WAITS = 30_000;

export class TalkWire implements Talk {
  /** By their ids. Unknown until a server has told them once. */
  private all: ReadonlyMap<string, Thread> | undefined;
  private readonly lists = new Set<(threads: readonly Thread[]) => void>();
  private readonly readers = new Set<Reader>();
  /** Counts the times that the threads came and went, so an answer from an earlier time does nothing. */
  private visit = 0;
  private isHere = false;
  /** The words that are on their way, */
  private onTheWay = 0;
  /** and the end of the last one's. */
  private before: Promise<unknown> = Promise.resolve();

  constructor(private readonly call: Call) {}

  /** Whether somebody has said something that may be on this page only. */
  public get hasUnsent(): boolean {
    return this.onTheWay > 0;
  }

  public threads(heard: (threads: readonly Thread[]) => void): () => void {
    this.lists.add(heard);
    if (this.all !== undefined) heard(this.inOrder(this.all));
    return () => {
      this.lists.delete(heard);
    };
  }

  public words(thread: string, heard: (words: readonly Word[]) => void): () => void {
    const reader = { thread, heard };
    this.readers.add(reader);
    if (this.isHere) void this.read(reader);
    return () => {
      this.readers.delete(reader);
    };
  }

  /**
   * Without a connection, a word goes out once there is one. So does a word whose answer got
   * lost, since the server knows it by its id. Each waits for the one before it, or somebody's
   * second thought could come first.
   */
  public async say({ on, ...word }: Parameters<Talk["say"]>[0]): Promise<void> {
    const until = Date.now() + WAITS;
    const input = { word: { ...word, ...(on && { on }) } };
    const send = (): Promise<unknown> =>
      this.call("mutation", "say", input, Math.max(1, until - Date.now()));
    const said = this.before.then(send).catch((error: unknown) => {
      if (isUnknownOutcome(error)) return send();
      throw error;
    });
    this.before = said.catch(() => undefined);
    this.onTheWay += 1;
    try {
      await said;
    } finally {
      this.onTheWay -= 1;
    }
  }

  public async change(thread: string, to: Parameters<Talk["change"]>[1]): Promise<void> {
    await this.call("mutation", "changeThread", { thread, ...to });
  }

  /** The line is up. These are all threads that there are now. */
  public comes(threads: readonly ThreadNews[]): void {
    this.visit += 1;
    this.isHere = true;
    this.all = new Map();
    // The newest words have to wait for those that came before them
    for (const reader of this.readers) reader.early = [];
    this.hears(threads);
    for (const reader of this.readers) void this.read(reader);
  }

  /** These are new, or have changed. */
  public hears(news: readonly ThreadNews[]): void {
    const all = new Map(this.all);
    for (const one of news) {
      if ("isGone" in one) all.delete(one.id);
      else all.set(one.id, one);
    }
    this.all = all;
    for (const heard of [...this.lists]) heard(this.inOrder(all));
    for (const one of news) {
      if ("isGone" in one || one.last === undefined) continue;
      for (const reader of [...this.readers]) this.tell(reader, one.last);
    }
  }

  /** The line is down. */
  public leaves(): void {
    this.visit += 1;
    this.isHere = false;
  }

  private inOrder(all: ReadonlyMap<string, Thread>): Thread[] {
    const last = (one: Thread): number => one.last?.when ?? 0;
    return [...all.values()].sort((one, other) => last(other) - last(one));
  }

  /** The newest word of a thread, for somebody who has one open. */
  private tell(reader: Reader, word: Word): void {
    if (reader.thread !== word.thread) return;
    if (reader.early === undefined) this.tellNew(reader, [word]);
    else reader.early = [...reader.early, word];
  }

  private tellNew(reader: Reader, words: readonly Word[]): void {
    const { known } = reader;
    const all = new Map(words.map((word) => [word.id, word]));
    const news = [...all.values()].filter(({ id }) => known?.has(id) !== true);
    reader.known = new Set([...(known ?? []), ...all.keys()]);
    // Whoever has just opened a thread also hears that nothing was said there yet
    if (news.length > 0 || known === undefined) reader.heard(news);
  }

  /** Reads what was said in a thread, and tells what is new to whoever has it open. */
  private async read(reader: Reader): Promise<void> {
    const { visit } = this;
    const isOver = (): boolean => visit !== this.visit || !this.readers.has(reader);
    reader.early ??= [];
    try {
      const { words } = await this.call<{ words: Word[] }>("query", "words", {
        thread: reader.thread,
      });
      if (isOver()) return;
      const { early = [] } = reader;
      delete reader.early;
      this.tellNew(reader, [...words, ...early]);
    } catch (error) {
      // Whoever may not see the board any more hears that from the board itself
      const isFinal = error instanceof QuickdrawError && error.code === "FORBIDDEN";
      if (isFinal || isOver()) return;
      setTimeout(() => {
        if (!isOver()) void this.read(reader);
      }, AGAIN);
    }
  }
}
