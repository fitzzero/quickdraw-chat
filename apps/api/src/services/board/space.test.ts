// Who can have how much of the memory that all open boards have together. Here that's a hundred bytes, with boards that
// only say how much they take and whose that is. What becomes of somebody who waits is in the tests with real pages.
import { isNoRoom } from "@project/shared";
import {
  describe,
  expect,
  it,
  // ── quickdraw-game:start ──
  vi,
  // ── quickdraw-game:end ──
} from "vitest";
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
    [{ ada: 24, ben: 30, cleo: 44 }, true, false],
    // and two together leave an eighth to all others, also when somebody else has a little
    [{ ada: 70, ben: 17 }, false, true],
    [{ ada: 70, ben: 18 }, false, false],
    [{ ada: 70, ben: 18, cleo: 2 }, false, false],
    [{ ada: 20, cleo: 68 }, false, true],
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
    // Two together leave an eighth, but whoever has little draws on
    [{ ada: 20, cleo: 68 }, false, true],
    [{ ada: 12, cleo: 80 }, true, true],
    // for a quarter more,
    [{ ada: 24, ben: 24, cleo: 30, dan: 30, eve: 17 }, true, true],
    // and then everybody waits
    [{ ada: 24, ben: 24, cleo: 30, dan: 30, eve: 18 }, false, false],
    [{ cleo: 126 }, false, false],
  ])("with %j has room for more on Ada's boards: %s, and on Ben's: %s", (has, ada, ben) => {
    const space = spaceWith(has);
    const draws = (who: string): boolean =>
      goesOn(() => {
        space.refuseMore(who);
      });
    expect([draws("ada"), draws("ben")]).toEqual([ada, ben]);
  });

  it.each<[has: Record<string, number>, isBack: boolean, gets: number]>([
    // Whoever comes back gets in for as long as the others draw on,
    [{ cleo: 90 }, false, 10],
    [{ cleo: 90 }, true, 35],
    [{ ada: 25, cleo: 75 }, true, 25],
    [{ cleo: 125 }, true, 0],
    // but not with more than a quarter
    [{ ada: 26, cleo: 40 }, true, 9],
    // A newcomer always has the last eighth, but whoever has something waits for that
    [{ cleo: 80 }, false, 12],
    [{ ada: 2, cleo: 80 }, false, 5],
  ])("with %j, and Ada's page back there: %s, opens one of hers with %d", (has, isBack, gets) => {
    const space = spaceWith(has);
    const opens = (part: number): boolean =>
      goesOn(() => {
        space.refuseBoard("ada", (part / 100) * ALL, isBack);
      });
    const most = Array.from({ length: 50 }, (_, k) => k + 1).filter(opens).length;
    expect(most).toBe(gets);
  });

  it.each<[has: Record<string, number>, part: number, isOpen: boolean]>([
    // Two leave an eighth also when it's the larger one who opens a large board, whoever of them was first
    [{ ada: 25, ben: 25 }, 50, false],
    [{ ben: 25, ada: 25 }, 50, false],
    [{ ada: 24, ben: 20 }, 50, false],
    [{ ben: 20, ada: 24 }, 50, false],
    [{ ada: 24, ben: 20 }, 43, true],
    [{ ben: 20, ada: 24 }, 43, true],
    // Only the largest other one counts, wherever they stand
    [{ ada: 24, cleo: 2, ben: 20 }, 44, false],
    [{ cleo: 2, ben: 20, ada: 24 }, 44, false],
    [{ ben: 20, ada: 24, cleo: 2 }, 44, false],
    [{ ada: 24, cleo: 2, ben: 20 }, 43, true],
  ])("with %j has room for one of Ada's with %d: %s", (has, part, isOpen) => {
    const space = spaceWith(has);
    const opens = goesOn(() => {
      space.refuseBoard("ada", (part / 100) * ALL);
    });
    expect(opens).toBe(isOpen);
  });

  // ── quickdraw-game:start ──
  it("counts all guests as one, who never open a board in the last quarter", () => {
    const opens = (has: Record<string, number>, who: string, isBack = false): boolean => {
      const space = spaceWith(has);
      for (const one of ["gil", "gus", "gwen"]) space.addGuest(one);
      return goesOn(() => {
        space.refuseBoard(who, 1, isBack);
      });
    };
    expect([opens({ cleo: 74 }, "gil"), opens({ cleo: 75 }, "gil")]).toEqual([true, false]);
    expect(opens({ cleo: 100 }, "gil", true)).toBe(true);
    // Each of them has little, but together that's more than a quarter
    expect(opens({ gus: 20, gwen: 20, cleo: 60 }, "gil", true)).toBe(false);
    expect(opens({ gus: 45, gwen: 45 }, "ada")).toBe(true);
    // and so they are one of the two who leave an eighth
    expect(opens({ gus: 40, gwen: 30, ada: 18 }, "ada")).toBe(false);
  });

  it("knows a guest for as long as they are here or have something, and a while after that", () => {
    vi.useFakeTimers({ now: 0 });
    const space = spaceWith({ gus: 38, gwen: 1, cleo: 35 });
    for (const one of ["gus", "gwen", "gil"]) space.addGuest(one);
    const draws = (who: string): boolean =>
      goesOn(() => {
        space.refuseMore(who);
      });
    const opens = (who: string): boolean =>
      goesOn(() => {
        space.refuseBoard(who, ALL / 50);
      });
    vi.setSystemTime(1_001);
    space.forgetGuests(["gil"], 1_000);
    expect([opens("gus"), opens("gwen"), opens("gil"), opens("ada")]).toEqual([
      ...[false, false, false, true],
    ]);
    // Gil has gone, but can still be on the way to a board
    vi.setSystemTime(2_001);
    space.forgetGuests([], 1_000);
    expect(opens("gil")).toBe(false);
    vi.setSystemTime(2_002);
    space.forgetGuests([], 1_000);
    expect([opens("gwen"), opens("gil"), draws("gil")]).toEqual([false, true, true]);
    vi.useRealTimers();
  });
  // ── quickdraw-game:end ──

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
