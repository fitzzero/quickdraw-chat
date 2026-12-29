// What a board's row has room for.
import { Room, type Start } from "@fitzzero/quickdraw-ui/board";
import { expect, it } from "vitest";
import { fitting, lettersOf, movedIn } from "./database.js";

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
  const { wrong } = new Room(some, Date.now).take({ id: "s", page: "q", at: 5, changes: [] }, ADA);
  expect(wrong).toEqual([expect.stringContaining("Too much has changed")]);
});

it("counts where each box was that has moved, and where it is", () => {
  const room = new Room({ n: 0, text: "Home\n  Menu\n", beside: {} }, Date.now);
  room.take(
    { id: "s", page: "p", at: 0, changes: [{ do: "rename", box: "Home", name: "Shop" }] },
    ADA,
  );
  expect(movedIn(room)).toBe("HomeShopHome.MenuShop.Menu".length);
});
