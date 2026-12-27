/**
 * The closed doors of boards, in the memory of one server. Whoever has the address
 * of a board that isn't shared with them can knock there. Whoever may share the
 * board sees who it is, and lets them in or not.
 *
 * - **Nothing here looks whether there is such a board.** So the answer to a knock
 *   is the same for every address, and takes the same time.
 * - **Nothing is stored.** When a server starts again, nobody is at its doors, and
 *   the pages that are knock once more.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { ContextRooms } from "@fitzzero/quickdraw-core/server";
import type { Who } from "@fitzzero/quickdraw-ui/board";

/** How long things take at a door, in milliseconds. */
export interface DoorTimes {
  /** So long somebody is at a door after they have knocked. */
  readonly knock: number;
  /** So long nobody hears them there, once somebody has said no. */
  readonly refused: number;
}

const MINUTE = 60_000;
/** So often one person can knock in a minute, at all doors together. */
const OFTEN = 5;
/** So many can be at one door. Nobody hears the next one. */
const MOST = 20;

/**
 * The app room of somebody at a door, by which the server notices when their last
 * page there goes. It's theirs alone: whoever is in a room hears who else is.
 */
const roomOf = (id: string, userId: string): string => `door:${userId}:${id}`;

export class Doors {
  /** Who is there, by the board's id and then by their own. */
  private readonly people = new Map<string, Map<string, { who: Who; until: number }>>();
  /** Until when nobody hears them, by the room that they would be in. */
  private readonly refused = new Map<string, number>();
  /** When somebody has knocked in the last minute. */
  private readonly lately = new Map<string, readonly number[]>();

  /** `tell` hears who is at a door, whenever that has changed. */
  constructor(
    private readonly times: DoorTimes,
    private readonly tell: (id: string, people: Who[]) => void,
  ) {}

  /** Who is at this door, the first one first. */
  public at(id: string): Who[] {
    return [...(this.people.get(id)?.values() ?? [])].map(({ who }) => who);
  }

  /** Throws when somebody has just knocked too often. That says nothing about any board. */
  public count(userId: string): void {
    const now = Date.now();
    const times = (this.lately.get(userId) ?? []).filter((time) => time > now - MINUTE);
    if (times.length >= OFTEN) {
      throw new QuickdrawError("RATE_LIMITED", "You have knocked too often. Try again in a minute");
    }
    this.lately.set(userId, [...times, now]);
  }

  /** Somebody knocks, over a socket. Nobody tells them what comes of it. */
  public knock(id: string, who: Who, rooms: Pick<ContextRooms, "join">): void {
    const [now, room] = [Date.now(), roomOf(id, who.id)];
    if (!rooms.join(room)) throw new QuickdrawError("VALIDATION", "Knock over a socket");
    if ((this.refused.get(room) ?? 0) > now) return;
    const here = this.people.get(id) ?? new Map<string, { who: Who; until: number }>();
    if (here.size >= MOST && !here.has(who.id)) return;
    this.people.set(id, here.set(who.id, { who, until: now + this.times.knock }));
    this.changed(id);
  }

  /** They have gone, or somebody has let them in. Answers whether they were there. */
  public leave(id: string, userId: string): boolean {
    const here = this.people.get(id);
    if (here?.delete(userId) !== true) return false;
    if (here.size === 0) this.people.delete(id);
    this.changed(id);
    return true;
  }

  /** Nobody is in this app room any more. If it was somebody's at a door, they have gone. */
  public leaveRoom(room: string): void {
    const [, userId, id] = /^door:([^:]+):(.+)$/s.exec(room) ?? [];
    if (userId !== undefined && id !== undefined) this.leave(id, userId);
  }

  /** Somebody has said no. They don't hear of it, and can't ask again for a while. */
  public turnAway(id: string, userId: string): void {
    if (!this.leave(id, userId)) return;
    this.refused.set(roomOf(id, userId), Date.now() + this.times.refused);
  }

  /** Forgets what is over. */
  public sweep(): void {
    const now = Date.now();
    for (const [id, here] of this.people) {
      for (const [userId, { until }] of here) if (until < now) this.leave(id, userId);
    }
    for (const [room, until] of this.refused) if (until < now) this.refused.delete(room);
    for (const [userId, times] of this.lately) {
      if (times.every((time) => time < now - MINUTE)) this.lately.delete(userId);
    }
  }

  /** Told after the answer to the call, so that never takes longer because somebody hears of it. */
  private changed(id: string): void {
    setImmediate(() => {
      this.tell(id, this.at(id));
    });
  }
}
