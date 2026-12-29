// The last strokes of a board by their ids, as its row and quickdraw-ui's `Room` say them.
import { Room, type Sent, type Stroke } from "@fitzzero/quickdraw-ui/board";
import { expect, it } from "vitest";
import { andThen, doneSaid, drawnIn } from "./database.js";

const by = { id: "ada", name: "Ada" };
const strokeOf = (n: number, id: string, page: string): Stroke => ({
  n,
  id,
  page,
  by,
  changes: [],
});
/** How a page calls its strokes: by itself, by its run, and by their count. */
const own = (page: string, count: number): string => `${page}:run:${String(count)}`;

it("says which page a stroke is from only where its id doesn't", () => {
  const drawn = andThen(
    [],
    [
      strokeOf(1, own("ada", 1), "ada"),
      strokeOf(2, "step 1", "agent:a"),
      // A page can have such a name, too
      strokeOf(3, own("a:b", 1), "a:b"),
      strokeOf(4, own("ada", 2), "ben"),
    ],
  );
  const said = doneSaid(drawn, 4);
  expect(said).toEqual({
    done: [own("ada", 1), "step 1", own("a:b", 1), own("ada", 2)],
    from: { 2: "agent:a", 4: "ben" },
  });
  // and it's the same after it was stored, also when that says nothing about a page
  const start = { n: 4, text: "", beside: {} };
  expect(doneSaid(drawnIn({ ...start, ...said }), 4)).toEqual(said);
  expect(doneSaid(drawnIn({ ...start, done: said.done ?? [] }), 4)).toEqual({ ...said, from: {} });
  expect(doneSaid(drawnIn(start), 4)).toEqual({ done: [], from: {} });
});

it("knows the last 400, and with them a room draws none of these twice", () => {
  const drawn = Array.from({ length: 450 }, (_, k) => strokeOf(k + 1, `step ${String(k)}`, "ada"));
  const all = andThen(drawn.slice(0, 300), drawn.slice(300));
  const said = doneSaid(all, 450);
  expect(said.done).toHaveLength(400);
  expect(Object.keys(said.from ?? {})).toHaveLength(400);

  const start = { n: 450, text: "Home\n", beside: {}, words: 1, since: 50, ...said };
  const room = new Room(start, Date.now);
  const add = (id: string, page: string): Sent => {
    const box = { name: `${page} ${id}` };
    return { id, page, at: 450, changes: [{ do: "add", into: "Home", box }] };
  };
  const { n } = room;
  expect(room.take(add("step 50", "ada"), by).stroke?.n).toBe(51);
  expect(room.take(add("step 449", "ada"), by).stroke?.n).toBe(450);
  expect(room.n).toBe(n);
  // It's another one when it's from another page, or from before the last 400
  expect(room.take(add("step 449", "ben"), by).stroke?.n).toBe(451);
  expect(room.take(add("step 49", "ada"), by).stroke?.n).toBe(452);
});
