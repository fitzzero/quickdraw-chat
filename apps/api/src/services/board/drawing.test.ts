// What a server knows of a board besides its drawing: which strokes it still knows, and whose the memory is. What it
// takes in memory is in `weight.test.ts`, and how it goes for people at a board in the tests with real pages.
import type { Change } from "@fitzzero/quickdraw-ui/bones";
import type { Sent, Start, Who } from "@fitzzero/quickdraw-ui/board";
import { isNoRoom } from "@project/shared";
import { describe, expect, it } from "vitest";
import { Drawing } from "./drawing.js";
import { Space } from "./space.js";
import type { Shares } from "./weight.js";

const [ADA, BEN]: readonly [Who, Who] = [
  { id: "ada", name: "Ada" },
  { id: "ben", name: "Ben" },
];
const EMPTY: Start = { n: 0, text: "", beside: {} };

/** A board, and the strokes of each person's page there. */
class Board {
  public readonly drawing: Drawing;
  private readonly open = new Map<string, { readonly shares: Shares }>();
  private count = 0;

  constructor(start: Start = EMPTY, memory = 1e12) {
    const drawing = new Drawing(start, new Space([this.open], memory));
    drawing.room.patience = Infinity;
    this.drawing = drawing;
    this.open.set("this one", {
      get shares() {
        return drawing.sharesFor(ADA.id);
      },
    });
  }

  /** Others have boards open that take so much. */
  public others(bytes: number): void {
    this.open.set("another one", { shares: new Map([["cleo", bytes]]) });
  }
  public sent(who: Who, changes: readonly Change[], more: Partial<Sent> = {}): Sent {
    this.count += 1;
    return {
      id: `${who.id}:${String(this.count)}`,
      page: who.id,
      at: this.drawing.room.n,
      changes,
      ...more,
    };
  }
  public draws(who: Who, changes: readonly Change[], more: Partial<Sent> = {}): Sent {
    const sent = this.sent(who, changes, more);
    expect(this.drawing.take(sent, who).wrong).toEqual([]);
    return sent;
  }
  /** Somebody goes on drawing. */
  public drawsOn(who: Who, many: number): void {
    for (let k = 0; k < many; k += 1) this.draws(who, [add(`${who.name} ${String(k)}`)]);
  }
  /** What takes back somebody's last stroke. */
  public back(who: Who): Sent {
    const { changes, beside, undoes } = this.drawing.room.undo(who.id) ?? {
      changes: [],
      undoes: "",
    };
    return this.sent(who, changes, { undoes, ...(beside && { beside }) });
  }
}
const add = (name: string, inside?: { name: string }[]): Change => ({
  do: "add",
  box: { name, ...(inside && { inside }) },
});
const range = (many: number): number[] => Array.from({ length: many }, (_, k) => k);

/** Ada's page with so many arrows that it takes more than any other stroke may have to bring it back, once she has removed it. */
function withLargePage(start?: Start, memory?: number): Board {
  const board = new Board(start, memory);
  board.draws(ADA, [
    add(
      "Large",
      range(601).map((k) => ({ name: `Box ${String(k)}` })),
    ),
  ]);
  const arrow = (k: number): Change => ({
    ...{
      do: "connect",
      arrow: { from: `Large.Box ${String(k)}`, to: `Large.Box ${String(k + 1)}`, does: "opens" },
    },
  });
  for (const half of [0, 300])
    board.draws(
      ADA,
      range(300).map((k) => arrow(half + k)),
    );
  board.draws(ADA, [{ do: "remove", box: "Large" }]);
  return board;
}
const hasLarge = ({ drawing }: Board): boolean =>
  drawing.room.tree.boxes.some(({ name }) => name === "Large");

describe("a stroke that takes back a large one", () => {
  it("is as large as it has to be, also when it has waited while others drew hundreds", () => {
    const board = withLargePage();
    const back = board.back(ADA);
    expect(back.changes.length).toBeGreaterThan(500);
    expect(board.drawing.wrongBack(back)).toBeUndefined();
    board.drawsOn(BEN, 420);
    // The page makes it anew then, because it's from before all of these
    const again = { ...back, id: "ada:again", at: board.drawing.room.n };
    expect(board.drawing.wrongBack(again)).toBeUndefined();
    expect(board.drawing.take(again, ADA).stroke).toBeDefined();
    expect(hasLarge(board)).toBe(true);
  });

  it("is like any other when the board has forgotten that one before anybody wanted it back", () => {
    const board = withLargePage();
    const back = board.back(ADA);
    board.drawsOn(BEN, 420);
    expect(board.drawing.wrongBack(back)).toMatch(/at most 500 changes/u);
    // Somebody else's page can't use it either
    const other = withLargePage();
    const hers = other.back(ADA);
    expect(other.drawing.wrongBack(hers)).toBeUndefined();
    other.drawsOn(BEN, 420);
    expect(other.drawing.wrongBack({ ...hers, page: BEN.id })).toMatch(/at most 500 changes/u);
  });

  it("is only answered again when it was drawn before, also after the server has started again", () => {
    const board = withLargePage();
    board.drawsOn(BEN, 200);
    const back = board.back(ADA);
    const { stroke } = board.drawing.take(back, ADA);
    board.drawsOn({ ...BEN, name: "Bens" }, 250);
    const { start } = board.drawing.down();
    const next = new Board(start);
    expect(next.drawing.wrongBack(back)).toBeUndefined();
    expect(next.drawing.take(back, ADA)).toMatchObject({ stroke: { n: stroke?.n }, wrong: [] });
    expect(next.drawing.room.n).toBe(start.n);
  });
});

describe("a stroke with the name of an old one", () => {
  it("is asked like any other when the board itself doesn't know that one any more", () => {
    const board = new Board();
    board.drawsOn(ADA, 30);
    const { start } = board.drawing.down();
    // So a board says it when it had to leave out how its oldest boxes were called
    const next = new Board({ ...start, since: 20 }, 4_000_000);
    const [old = "", last = ""] = [start.done?.[2], start.done?.at(-1)];
    const large = [
      add(
        "New",
        range(1_500).map((k) => ({ name: `Box ${String(k)}` })),
      ),
    ];
    const { stroke, wrong } = next.drawing.take(
      { id: old, page: "ada", at: 30, changes: large },
      ADA,
    );
    expect([stroke, wrong]).toEqual([
      undefined,
      [expect.stringMatching(/too much for this board/u)],
    ]);
    const known = next.drawing.take({ id: last, page: "ada", at: 29, changes: large }, ADA);
    expect(known).toMatchObject({ stroke: { n: 30 }, wrong: [] });
  });
});

describe("whose the memory of a board is", () => {
  const of = (board: Board, who: Who): number => board.drawing.sharesFor(ADA.id).get(who.id) ?? 0;

  it("counts what was refused for whoever has sent it, until another server has written the board", () => {
    const board = new Board();
    board.draws(ADA, [add("Home")]);
    const { weight } = board.drawing;
    const gone = range(20).map((k): Change => ({ do: "remove", box: `Nothing ${String(k)}` }));
    for (let k = 0; k < 450; k += 1) board.drawing.take(board.sent(BEN, gone), BEN);
    const his = of(board, BEN);
    // For the last 400 of them, a sentence or more each
    expect(his).toBeGreaterThan(400 * 700);
    expect(his).toBeLessThan(400 * 2_600);
    expect(board.drawing.weight - his).toBe(weight);
    expect(of(board, ADA)).toBeCloseTo(weight);

    const { start } = board.drawing.down();
    board.drawing.again({ n: 1, tree: board.drawing.room.tree }, start);
    expect(of(board, BEN)).toBe(0);
  });

  it("counts for whoever puts pages somewhere else, again and again", () => {
    const board = new Board();
    board.draws(
      ADA,
      range(100).map((k) => add(`Page ${String(k)}`)),
    );
    const before = of(board, BEN);
    for (let k = 0; k < 10; k += 1) {
      const places = Object.fromEntries(
        range(100).map((j) => [`Page ${String(j)}`, [k, j] as const]),
      );
      board.draws(BEN, [], { beside: { places } });
    }
    expect(of(board, BEN) - before).toBeGreaterThan(10 * 100 * 200);
  });
});

describe("when the server has no room for more", () => {
  const waits = (board: Board, sent: Sent): boolean => {
    try {
      board.drawing.take(sent, ADA);
      return false;
    } catch (error) {
      if (!isNoRoom(error)) throw error;
      return true;
    }
  };

  it("a page that only goes somewhere else waits, too, and nothing waits that only takes something away", () => {
    const board = new Board(EMPTY, 10_000_000);
    board.draws(
      ADA,
      range(500).map((k) => add(`Page ${String(k)}`)),
    );
    board.others(12_500_000);
    expect(waits(board, board.sent(ADA, [add("New")]))).toBe(true);
    expect(waits(board, board.sent(ADA, [], { beside: { places: { "Page 1": [1, 1] } } }))).toBe(
      true,
    );
    for (const [changes, beside] of [
      [[{ do: "remove", box: "Page 1" }], { places: { "Page 1": null } }],
      [[{ do: "set", box: "Page 2", facts: {}, not: ["kind"] }], undefined],
      [[], { notes: [{ id: "none", says: null }] }],
    ] as [Change[], Sent["beside"]][]) {
      expect(waits(board, board.sent(ADA, changes, beside && { beside }))).toBe(false);
    }
  });
});
