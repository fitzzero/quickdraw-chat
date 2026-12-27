/**
 * How a page and the server talk about what people and agents say to each other at a
 * board. quickdraw-ui draws that, and has the same types: these here go once this app
 * takes a version of it that brings them.
 */

import type { Who } from "@fitzzero/quickdraw-ui/board";

/** One conversation beside the drawing. */
export interface Thread {
  readonly id: string;
  /** Its name, or else its first words. */
  readonly title: string;
  readonly by: Who;
  /** The agent whose matter it is. The server gives it to one of those who are there, and only that one is woken. */
  readonly with?: Who;
  /** What it points at. Only whoever has the thread open sees them on the board. */
  readonly pins: readonly Pin[];
  readonly isDone?: true;
  /** For the list: how many words it has, and the newest one. */
  readonly count: number;
  readonly last?: Word;
}
export interface Pin {
  /** 1, 2, 3, in the order in which they came into the thread. The server counts, and a number never changes. */
  readonly n: number;
  /** The address of its box or page, as it's called now. Without one, it's gone. */
  readonly on?: string;
}
export interface Word {
  readonly id: string;
  readonly thread: string;
  readonly by: Who;
  /** Where it says [2], and the thread has such a pin, it means that one. */
  readonly says: string;
  /** The pins that came with it. */
  readonly pins: readonly number[];
  /** It waits for an answer. Only agents ask. */
  readonly asks?: true;
  /** By the server's clock, in milliseconds since 1970. */
  readonly when: number;
}
export interface Talk {
  /** All threads, at first and each time that one is new or has changed. The one with the newest word comes first. */
  threads(heard: (threads: readonly Thread[]) => void): () => void;
  /** The last two hundred words of one thread first, then each new one. After a break, what one has missed. */
  words(thread: string, heard: (words: readonly Word[]) => void): () => void;
  /**
   * With the id of a thread that isn't there yet, it begins one. `on` are the addresses of the boxes that it points
   * at. Rejects when it hasn't arrived. The same `id` twice is one word.
   */
  say(word: {
    readonly id: string;
    readonly thread: string;
    readonly says: string;
    readonly on?: readonly string[];
  }): Promise<void>;
  change(thread: string, to: { readonly title?: string; readonly isDone?: boolean }): Promise<void>;
}
