// What a board takes, in its row and in memory.
import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Start } from "@fitzzero/quickdraw-ui/board";
import { expect, it } from "vitest";
import { fitting, lettersIn, lettersOf, weightsSince } from "./size.js";

const ADA = { id: "ada", name: "Ada" };
const start: Start = {
  n: 9,
  text: "Home: screen\n",
  beside: { places: { Home: [0, 0] } },
  since: 5,
  moved: [6, 7, 8].map((n) => ({ n, page: "p", moved: { [`A${String(n)}`]: "B" } })),
};
const oneMove = JSON.stringify(start.moved?.[0]).length;

it("lets go of what was moved first, when there's no room for all of it", () => {
  const most = lettersOf(start);
  expect(fitting(start, most + 3 * oneMove, 0)).toBe(start);
  const some = fitting(start, most + 2 * oneMove, 0);
  expect(some).toEqual({ ...start, since: 6, moved: start.moved?.slice(1) });
  // the board itself stays, whatever it has
  expect(fitting(start, 10, 0)).toEqual({ ...start, since: 8, moved: [] });
  // and what was moved last has some room on a full one, too
  expect(fitting(start, 10, oneMove)).toEqual({ ...start, since: 7, moved: start.moved?.slice(2) });

  // A page that was there at stroke 5 has missed something that nobody knows any more
  const { wrong } = new Room(some).take({ id: "s", page: "q", at: 5, changes: [] }, ADA);
  expect(wrong).toEqual([expect.stringContaining("Too much has changed")]);
});

it("counts each stroke with the page that it has changed", () => {
  const boxes = Array.from({ length: 500 }, (_, k) => `  Box ${String(k)}`);
  const room = new Room({ n: 0, text: ["Home: screen", ...boxes, "Shop"].join("\n"), beside: {} });
  const draws = (id: string, change: Change): void => {
    room.take({ id, page: "p", at: room.n, changes: [change] }, ADA);
  };
  draws("a", { do: "set", box: "Shop", facts: { wide: 10 } });
  draws("b", { do: "set", box: "Home", facts: { wide: 10 } });
  draws("c", { do: "rename", box: "Home", name: "Start" });
  const [small = 0, large = 0, moves = 0] = weightsSince(room, 0);
  expect(small).toBeLessThan(20_000);
  expect(large).toBeGreaterThan(100_000);
  expect(moves).toBeGreaterThan(large + 50_000);
  expect(weightsSince(room, 2)).toEqual([moves]);
  expect(lettersIn(room)).toBe(lettersOf(room.start()));
});
