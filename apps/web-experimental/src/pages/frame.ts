// What the frame around every page knows: who is here, their latest chats, and whether the line is there.
// It's there once for all pages, so nothing of that is asked for again when somebody goes on. It knows no
// page and no browser, so a test runs it against the real server.
import {
  type QuickdrawConnection,
  holdCollection,
  holdEntity,
  liveStoreOf,
} from "@fitzzero/quickdraw-core/client/core";
import { chatContract, userContract } from "@project/shared";
import { type LookName, USUAL } from "../looks/names";
import { type Session, sessionOf } from "../session";
import type { Services } from "./admin";

export interface Chat {
  readonly id: string;
  readonly title: string;
}
/** Somebody who is signed in. */
interface Person {
  readonly id: string;
  readonly name: string;
  /** What stands below the name: the address, or that somebody is a guest. */
  readonly email: string;
  /** The address of their picture, if they have one. */
  readonly face: string | null;
  /** Has only come to play, so the chats aren't there for them. */
  readonly isGuest: boolean;
  /** Has a service to look after. */
  readonly isAdmin: boolean;
  /** Why nobody knows what they're called, when their own row didn't come. */
  readonly error?: unknown;
}
export interface Around {
  /** Whose session it is, as soon as the server has said that. What they're called comes later. */
  readonly me: string | undefined;
  /**
   * "too old": the server was updated, and this page is from before. It has loaded again by itself
   * already (quickdraw-core does that once), and that didn't help.
   */
  readonly who: "connecting" | "nobody" | "too old" | Person;
  readonly chats: "loading" | "failed" | readonly Chat[];
  /** What somebody may look after. Only the admin's page asks for it, and then it stays. */
  readonly services: Services;
  /** So many chats stood in the menu when somebody was signed in on this device the last time. */
  readonly awaited: number | undefined;
  /** It has taken so long that somebody wonders. */
  readonly isSlow: boolean;
  /** The line was there, and is on its way again. */
  readonly isLost: boolean;
  readonly isFolded: boolean;
  /** Which look all pages wear. */
  readonly look: LookName;
  /** Whether it's dark on them, as on the device or because somebody has chosen that. */
  readonly isNight: boolean;
  /** Whether it's dark on the device. */
  readonly isNightOutside: boolean;
  /** What somebody has to hear right now. */
  readonly says: string | null;
}

/** An app without the game has no guests, and its people have no such field. */
const isGuest = (user: object): boolean => "isGuest" in user && user.isGuest === true;

/** So many chats stand in the sidebar. */
export const LATEST = 3;
/** A normal connection is there long before that, in milliseconds. */
const SLOW = 2_500;
/** So long one can read what it says. */
const READING = 6_000;

/** Nothing has come from the server yet, and nobody has done anything. */
export const NOTHING_YET: Around = {
  ...{ look: USUAL.day, isNight: false, isNightOutside: false },
  ...{ me: undefined, who: "connecting", chats: "loading", awaited: undefined },
  services: { isAsking: true },
  ...{ isSlow: false, isLost: false, isFolded: false, says: null },
};

export class Frame {
  public now = NOTHING_YET;
  private readonly heard = new Set<(now: Around) => void>();
  private held: ReturnType<Frame["hold"]> | undefined;
  /** Whose page it is. Somebody else gets it anew (pages-page.ts), and until then it says that nobody is here. */
  private owner: string | undefined;
  /** Chats that are on their way. */
  private readonly asked = new Set<string>();
  private slow: ReturnType<typeof setTimeout> | undefined;
  private reading: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly connection: QuickdrawConnection) {
    connection.subscribe(this.look);
    this.look();
  }

  /** `show` hears of every change from now on. Answers with how to stop. */
  public follow(show: (now: Around) => void): () => void {
    this.heard.add(show);
    return () => {
      this.heard.delete(show);
    };
  }

  public set(change: Partial<Around>): void {
    this.now = { ...this.now, ...change };
    for (const show of this.heard) show(this.now);
  }

  /** Says something, for as long as it takes to read. */
  public say(says: string): void {
    clearTimeout(this.reading);
    this.set({ says });
    this.reading = setTimeout(() => {
      this.set({ says: null });
    }, READING);
  }

  /** Asks for the latest chats again. */
  public readonly again = (): void => {
    // What comes of it, or that it failed again, comes by itself
    this.held?.chats.refresh().catch(() => undefined);
  };

  private hold(userId: string) {
    const store = liveStoreOf(this.connection);
    const user = holdEntity(store, { contract: userContract, id: userId }, this.look);
    // As many as the server likes to give at once: the page with all chats holds the same list
    const list = { contract: chatContract, collection: "myChats", scope: userId } as const;
    const chats = holdCollection(store, list, this.look);
    return { userId, user, chats };
  }

  private readonly look = (): void => {
    const state = this.connection.getState();
    const session = sessionOf(state);
    const somebody = session.is === "signed in" ? session.userId : undefined;
    this.owner ??= somebody;
    const userId = somebody === this.owner ? somebody : undefined;
    if (this.held?.userId !== userId) {
      this.held?.user.release();
      this.held?.chats.release();
      this.held = userId === undefined ? undefined : this.hold(userId);
    }
    const who = this.who(somebody === userId ? session.is : "signed out");
    this.wait(who === "connecting");
    this.set({ me: userId, who, chats: this.chats(), isLost: state.reconnecting });
  };

  private who(is: Session["is"]): Around["who"] {
    // Once a session is over, all stays as it is until the server says who is here by now
    const isOver = is === "connecting" && this.now.who === "nobody";
    if (is === "signed out" || isOver) return "nobody";
    if (is === "failed") return "too old";
    if (this.held === undefined) return "connecting";
    const { data: user, error } = this.held.user.current();
    const isAdmin = Object.values(this.connection.getState().serviceAccess ?? {}).includes("Admin");
    if (user === undefined) {
      // Without that row, one can still do everything else
      const unnamed = { id: this.held.userId, name: "User", email: "", face: null };
      return error === null ? "connecting" : { ...unnamed, isGuest: false, isAdmin, error };
    }
    const { id, name, email = "", image: face } = user;
    // The one of a guest only says that they are one
    const hasOnlyCome = isGuest(user);
    const address = hasOnlyCome ? "Guest" : email;
    return { id, name: name ?? "User", email: address, face, isGuest: hasOnlyCome, isAdmin };
  }

  private chats(): Around["chats"] {
    if (this.held === undefined) return "loading";
    const { index, items, byId, isLoading, error } = this.held.chats.current();
    if (error !== null && items.length === 0) return "failed";
    if (isLoading) return "loading";
    // The server tells the order of all chats, and only what stands in the first ones. When somebody
    // says something in another one, that has to be asked for, and until then all stays as it is
    const latest = (index ?? items).slice(0, LATEST).map(({ id }) => id);
    const there = latest.flatMap((id) => byId.get(id) ?? []);
    if (there.length === latest.length) return there;
    this.ask(latest.filter((id) => !byId.has(id)));
    return this.now.chats;
  }

  /** Asks for these chats, and for none of them twice at a time. */
  private ask(ids: readonly string[]): void {
    const missing = ids.filter((id) => !this.asked.has(id));
    if (missing.length === 0) return;
    for (const id of missing) this.asked.add(id);
    const settle = (): void => {
      for (const id of missing) this.asked.delete(id);
    };
    // Without them, the list stays as it is until the next change
    this.held?.chats.loadItems(missing).then(settle, settle);
  }

  private wait(isWaiting: boolean): void {
    if (isWaiting === (this.slow !== undefined)) return;
    clearTimeout(this.slow);
    const late = (): void => {
      this.set({ isSlow: true });
    };
    this.slow = isWaiting ? setTimeout(late, SLOW) : undefined;
    if (!isWaiting) this.set({ isSlow: false });
  }
}
