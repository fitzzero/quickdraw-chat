// Who can have how much of the memory that all open boards have together. Here that's a hundred bytes, with boards that
// only say how much they take and whose that is. What becomes of somebody who waits is in the tests with real pages.
import { isNoRoom } from "@project/shared";
import { describe, expect, it } from "vitest";
import { Space } from "./space.js";

const ALL = 100 * 1_000_000;
/** All of it, when these people have so many hundredths. */
function spaceWith(has: Readonly<Record<string, number>>): Space {
  const boards = Object.entries(has).map(([who, part]) => {
    const shares = new Map([[who, (part / 100) * ALL]]);
    return [who, { shares }] as const;
  });
  return new Space([new Map(boards)], ALL);
}
/** Whether somebody can go on. Otherwise they hear that there's no room, and wait. */
function goesOn(act: () => void): boolean {
  try {
    act();
    return true;
  } catch (error) {
    if (!isNoRoom(error)) throw error;
    return false;
  }
}

describe("the memory for all open boards", () => {
  it.each<[has: Record<string, number>, ada: boolean, ben: boolean]>([
    [{ ada: 26, cleo: 48 }, true, true],
    // The last quarter is for those who have less than one
    [{ ada: 26, cleo: 50 }, false, true],
    [{ ada: 70, ben: 24 }, false, true],
    [{ ada: 24, ben: 30, cleo: 44 }, true, false],
    // Nobody opens one more when nothing is left,
    [{ ada: 24, cleo: 76 }, false, false],
  ])("with %j has room for one more board of Ada's: %s, and of Ben's: %s", (has, ada, ben) => {
    const space = spaceWith(has);
    const opens = (who: string): boolean =>
      goesOn(() => {
        space.refuseBoard(who, 1);
      });
    expect([opens("ada"), opens("ben")]).toEqual([ada, ben]);
  });

  it.each<[has: Record<string, number>, ada: boolean, ben: boolean]>([
    [{ ada: 26, cleo: 48 }, true, true],
    [{ ada: 26, cleo: 50 }, false, true],
    // but whoever is at one draws on for a quarter more
    [{ ada: 24, cleo: 100 }, true, true],
    // and then everybody waits
    [{ ada: 24, cleo: 102 }, false, false],
    [{ cleo: 126 }, false, false],
  ])("with %j has room for more on Ada's boards: %s, and on Ben's: %s", (has, ada, ben) => {
    const space = spaceWith(has);
    const draws = (who: string): boolean =>
      goesOn(() => {
        space.refuseMore(who);
      });
    expect([draws("ada"), draws("ben")]).toEqual([ada, ben]);
  });

  it("lets everybody take something away for much longer, but not without end", () => {
    const takes = (has: Record<string, number>, there = 0): boolean =>
      goesOn(() => {
        spaceWith(has).refuseLess("ada", (there / 100) * ALL);
      });
    expect([takes({ ada: 80 }), takes({ ada: 30, ben: 95 })]).toEqual([true, true]);
    expect([takes({ ada: 88 }), takes({ ada: 5, ben: 146 })]).toEqual([false, false]);
    // What stands on the board itself is no reason to keep it
    expect([takes({ ada: 200 }, 115), takes({ ada: 200 }, 110)]).toEqual([true, false]);
  });
});
