// How much a stroke adds to a board. That's said before it's done, so what counts here is that it's
// never less than what the stroke really adds.
import { type Box, type Change, entries, type Facts } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Sent } from "@fitzzero/quickdraw-ui/board";
import { describe, expect, it } from "vitest";
import { forgetMost, growthOf, onlyTakesAway, tooMuch } from "./size.js";
import { weightOfRoom } from "./weight.js";

/** An empty board that has all the time it needs. On a busy computer, a large stroke can take more than a second. */
function newRoom(): Room {
  const room = new Room(undefined, Date.now);
  room.patience = Infinity;
  return room;
}
const ada = { id: "ada", name: "Ada".padEnd(100, "a") };
let count = 0;
function sentTo(room: Room, changes: readonly Change[], more: Partial<Sent> = {}): Sent {
  count += 1;
  return { id: `ada:run:${String(count)}`, page: "ada", at: room.n, changes, ...more };
}
/** The letters of a board's row, without what it says about its last strokes. */
function lettersOf(room: Room): number {
  const { text, beside } = room.start();
  return text.length + JSON.stringify(beside).length;
}
const boxes = (many: number, inside?: readonly Box[]): Box[] =>
  Array.from({ length: many }, (_, k) => ({ name: `Box ${String(k)}`, ...(inside && { inside }) }));
/** Boxes in each other, and the address of the innermost one. */
function chain(...names: string[]): Box {
  const [name = "", ...others] = names;
  return { name, ...(others.length > 0 && { inside: [chain(...others)] }) };
}

/** Numbers that look like any, and are the same in each run. */
function numbers(seed: number): (most: number) => number {
  let last = seed;
  return (most) => {
    last = (last * 48_271) % 2_147_483_647;
    return last % most;
  };
}

const pickWith =
  (next: (most: number) => number) =>
  <T>(...all: readonly [T, ...T[]]): T =>
    all[next(all.length)] ?? all[0];

/** What a box says about how it looks, each at random. */
function looksFrom(next: (most: number) => number): Facts {
  const pick = pickWith(next);
  const is = (many: number): boolean => next(many) === 0;
  const kind = pick("text", "title", "button", "link", "picture");
  const words = pick(
    "Save",
    "Something that one reads",
    'a "quote" and a \\',
    "two\nlines",
    "\u0001",
  );
  return {
    ...(is(2) && { kind, ...(kind !== "picture" && is(2) && { words }) }),
    ...(is(5) && { row: true }),
    ...(is(3) && { wide: 1 + next(5_000) }),
    ...(is(3) && { high: 1 + next(5_000) }),
    ...(is(5) && { thick: 1 + next(50) }),
    ...(is(5) && { many: true }),
    ...(is(5) && { turned: pick(-9, 9, 45) }),
    ...(is(5) && { at: pick("middle", "top left", "bottom right") }),
  };
}

/** Everything that a box can say about itself. */
function factsFrom(next: (most: number) => number, paths: readonly string[]): Facts {
  const pick = pickWith(next);
  const [is, to] = [(many: number): boolean => next(many) === 0, paths[next(paths.length || 1)]];
  return {
    ...looksFrom(next),
    ...(is(5) && {
      onlyIn: pick<string | string[]>("a", ["a", "b"], ["a", "b", "c", "d", "e", "f"]),
    }),
    ...(is(6) && to !== undefined && { over: to }),
    ...(is(6) && to !== undefined && { near: [{ side: pick("below", "in front of"), to, by: 8 }] }),
  };
}

describe("what a stroke adds", () => {
  it.each([1, 2, 3])("is never less than what it really does (%i)", (seed) => {
    const next = numbers(seed);
    const room = newRoom();
    let taken = 0;
    for (let k = 0; k < 120; k += 1) {
      const paths = entries(room.tree).map(({ path }) => path);
      const any = (): string => paths[next(paths.length || 1)] ?? "";
      const name = (): string => ["Box", "a\\b", "Pay → Done", "“Quoted”"][next(4)] + String(k);
      const box = (deep: number): Box => ({
        ...{ name: name(), ...factsFrom(next, paths) },
        ...(deep > 0 && { inside: [{ ...box(deep - 1), name: "In" }] }),
      });
      const changes = Array.from({ length: 1 + next(4) }, (_, j): Change => {
        if (paths.length < 5 || next(3) === 0) {
          const into = next(4) === 0 ? "" : any();
          return { do: "add", into, box: { ...box(next(4)), name: `${name()} ${String(j)}` } };
        }
        if (next(4) === 0) return { do: "remove", box: any() };
        if (next(3) > 0) return { do: "set", box: any(), facts: factsFrom(next, paths) };
        return { do: "connect", arrow: { from: any(), to: any(), does: "opens → that" } };
      });
      const beside = {
        notes: [{ id: `note ${String(next(9))}`, says: next(3) === 0 ? null : '"\n', on: any() }],
        places: { [any()]: next(3) === 0 ? null : ([next(9_999) / 3, 0] as const) },
      };
      const sent = sentTo(room, changes, paths.length > 5 && next(3) === 0 ? { beside } : {});
      const [more, letters, bytes] = [growthOf(room, sent), lettersOf(room), weightOfRoom(room)];
      const { stroke } = room.take(sent, ada);
      if (stroke === undefined) continue;
      taken += 1;
      expect(lettersOf(room) - letters).toBeLessThanOrEqual(more.letters);
      // each stroke itself takes a little, and keeps the boxes around what it has changed
      expect(weightOfRoom(room) - bytes).toBeLessThanOrEqual(more.bytes + 25_000);
    }
    expect(taken).toBeGreaterThan(90);
  });

  it("is a lot in memory when boxes far in others come, go further in, or get a longer name", () => {
    const room = newRoom();
    const [far, name] = [Array.from({ length: 40 }, (_, k) => `In ${String(k)}`), "n".repeat(100)];
    const grows = (changes: readonly Change[], atLeast: number): void => {
      const sent = sentTo(room, changes);
      const [{ bytes }, before] = [growthOf(room, sent), weightOfRoom(room)];
      expect(room.take(sent, ada).wrong).toEqual([]);
      const grew = weightOfRoom(room) - before;
      expect(grew).toBeGreaterThan(atLeast);
      expect(bytes).toBeGreaterThan(grew - 25_000);
      expect(bytes).toBeLessThan(1.5 * grew);
    };
    const [home, last] = ["Home", ["Home", ...far].join(".")];
    grows([{ do: "add", box: { name: home, inside: [chain(...far)] } }], 40 * 440);
    // Each box has all of its address
    grows([{ do: "add", into: last, box: { name: "List", inside: boxes(900) } }], 900 * 2 * 240);
    grows([{ do: "rename", box: `${last}.List`, name }], 900 * 2 * 95);
    grows([{ do: "rename", box: home, name: `${name} 2` }], 900 * 2 * 95);
    // The board keeps the address of each box that a stroke changes several times, to take that back
    const list = `${last.replace(home, `${name} 2`)}.${name}`;
    const changed = Array.from({ length: 150 }, (_, k) => `Box ${String(k)}`);
    grows(
      changed.map((one) => ({ do: "rename", box: `${list}.${one}`, name: `${one}x` })),
      150 * 3 * 2 * list.length,
    );
    grows([{ do: "add", box: { name: "Shop", inside: boxes(900) } }], 900 * 440);
    grows([{ do: "move", box: "Shop", into: last.replace(home, `${name} 2`) }], 900 * 2 * 240);
  });

  it("is a lot when boxes go far into others, and nothing when they come out", () => {
    const room = newRoom();
    const deep = Array.from({ length: 60 }, (_, k) => `In ${String(k)}`);
    room.take(sentTo(room, [{ do: "add", box: { name: "Home", inside: [chain(...deep)] } }]), ada);
    room.take(sentTo(room, [{ do: "add", box: { name: "Shop", inside: boxes(500) } }]), ada);
    const [far, before] = [["Home", ...deep].join("."), lettersOf(room)];
    const goesIn = sentTo(room, [{ do: "move", box: "Shop", into: far }]);
    const { letters } = growthOf(room, goesIn);
    room.take(goesIn, ada);
    const grew = lettersOf(room) - before;
    expect(grew).toBeGreaterThan(501 * 60 * 2);
    expect(letters).toBeGreaterThan(grew);
    expect(letters).toBeLessThan(1.1 * grew);
    const comesOut = growthOf(room, sentTo(room, [{ do: "move", box: `${far}.Shop`, into: "" }]));
    // the stroke says where it was
    expect(comesOut.letters).toBeLessThan(3 * far.length);
  });

  it("is that of a whole page, when the same stroke has just given a box this name", () => {
    const room = newRoom();
    const shop = {
      name: "Shop",
      inside: [{ name: "Small" }, { name: "Large", inside: boxes(900) }],
    };
    room.take(
      sentTo(room, [{ do: "add", box: { name: "Home", inside: [chain("a", "b", "c")] } }]),
      ada,
    );
    room.take(sentTo(room, [{ do: "add", box: shop }]), ada);
    const before = lettersOf(room);
    const sent = sentTo(room, [
      { do: "rename", box: "Shop.Small", name: "Old" },
      { do: "rename", box: "Shop.Large", name: "Small" },
      { do: "move", box: "Shop.Small", into: "Home.a.b.c" },
    ]);
    const { letters } = growthOf(room, sent);
    room.take(sent, ada);
    expect(lettersOf(room) - before).toBeGreaterThan(900 * 3 * 2);
    expect(letters).toBeGreaterThan(lettersOf(room) - before);
  });

  it("is no less in memory, and not much more", () => {
    const room = newRoom();
    const at = (k: number): string => `Home.Box ${String(k)}`;
    const many = <T>(of: (k: number) => T): T[] => Array.from({ length: 400 }, (_, k) => of(k));
    const remarks = Array.from({ length: 200 }, (_, k) => ({
      id: `note ${String(k)}`,
      says: "Hello",
    }));
    const beside = (to: string): Facts["near"] =>
      (["behind", "right of", "above"] as const).map((side) => ({ side, to, by: 8 }));
    /** A choice with as many answers as one can have. */
    const choice: Facts = {
      ...{ kind: "choice", words: "Any" },
      moreWords: Array.from({ length: 199 }, (_, k) => `No ${String(k)}`),
    };
    for (const [changes, more] of [
      [[{ do: "add", box: { name: "Home", kind: "screen", inside: boxes(1_500) } }]],
      [many((k) => ({ do: "set", box: at(k), facts: { kind: "text", words: "a".repeat(100) } }))],
      [many((k) => ({ do: "connect", arrow: { from: at(k), to: at(k + 1), does: "opens" } }))],
      [many((k) => ({ do: "rename", box: at(k), name: `Another ${String(k)}` }))],
      [[], { beside: { notes: remarks } }],
      [many((k) => ({ do: "set", box: at(1_000 + k), facts: { near: beside(at(500 + k)) } }))],
      [
        [
          {
            do: "add",
            box: { name: "Form", inside: boxes(40).map((one) => ({ ...one, ...choice })) },
          },
        ],
      ],
      [many((k) => ({ do: "set", box: at(1_450 + k), facts: choice })).slice(0, 40)],
    ] as [Change[], Partial<Sent>?][]) {
      const sent = sentTo(room, changes, more);
      const [{ bytes }, before] = [growthOf(room, sent), weightOfRoom(room)];
      expect(room.take(sent, ada).wrong).toEqual([]);
      expect(weightOfRoom(room) - before).toBeLessThan(bytes);
      expect(weightOfRoom(room) - before).toBeGreaterThan(bytes / 3);
    }
  });

  it("is little in memory, and nothing in the row, when it takes something away or puts a page elsewhere", () => {
    const room = newRoom();
    const home = {
      name: "Home",
      inside: [{ name: "Save", kind: "button", words: "Save" }],
    } as const;
    const beside = {
      places: { Home: [1000, 1000] as const },
      notes: [{ id: "note", says: "Hello" }],
    };
    room.take(sentTo(room, [{ do: "add", box: home }], { beside }), ada);
    for (const [isLess, changes, more] of [
      [true, [{ do: "remove", box: "Home.Save" }]],
      [true, [{ do: "set", box: "Home.Save", facts: {}, not: ["words"] }]],
      [true, [], { beside: { notes: [{ id: "note", says: null }], places: { Home: null } } }],
      [false, [], { beside: { places: { Home: [10, 10] } } }],
    ] as [boolean, Change[], Partial<Sent>?][]) {
      const sent = sentTo(room, changes, more);
      const { letters, bytes } = growthOf(room, sent);
      expect(letters).toBe(0);
      expect(bytes).toBeGreaterThan(1_500);
      expect(bytes).toBeLessThan(3_500);
      // Only what takes something away goes through when nothing else does
      expect(onlyTakesAway(sent)).toBe(isLess);
    }
  });
});

describe("a board that gets full", () => {
  const LARGE = { letters: 100_000, bytes: 1_000_000 };
  const SMALL = { letters: 100, bytes: 1_000 };

  it("takes large strokes for a shorter time than small ones, and what takes something away longest", () => {
    const most = 10_000_000;
    const takes = (bytes: number, more: typeof LARGE, isLess = false): boolean =>
      tooMuch({ letters: 0, bytes, there: () => bytes, most }, more, isLess) === undefined;
    expect([takes(5_000_000, LARGE), takes(5_000_000, SMALL)]).toEqual([true, true]);
    expect([takes(9_000_000, LARGE), takes(9_000_000, SMALL)]).toEqual([false, true]);
    expect([takes(most, SMALL), takes(most, LARGE, true)]).toEqual([false, true]);
    expect(takes(2 * most, SMALL, true)).toBe(false);
  });

  it("goes on taking small strokes as long as it isn't full of what stands there, but of strokes that it keeps", () => {
    const most = 10_000_000;
    const takes = (there: number, more: typeof LARGE, isLess = false): boolean =>
      tooMuch({ letters: 0, bytes: 1.4 * most, there: () => there, most }, more, isLess) ===
      undefined;
    expect([takes(5_000_000, SMALL), takes(5_000_000, SMALL, true)]).toEqual([true, true]);
    expect([takes(5_000_000, LARGE), takes(5_000_000, LARGE, true)]).toEqual([false, false]);
    expect([takes(most, SMALL), takes(most, SMALL, true)]).toEqual([false, false]);
  });

  it("has a row of so many letters, and a little more for what comes back", () => {
    const with_ = (letters: number, isLess = false): string | undefined =>
      tooMuch({ letters, bytes: 0, there: () => 0, most: 1e9 }, LARGE, isLess);
    expect(with_(2_300_000)).toBeUndefined();
    expect(with_(2_450_000)).toMatch(/as large as it can get/u);
    expect(with_(2_450_000, true)).toBeUndefined();
    expect(with_(2_950_000, true)).toMatch(/as large as it can get/u);
    // A page that only lies somewhere else is no longer there
    const moved = { letters: 0, bytes: 1_000 };
    const full = { letters: 2_900_000, bytes: 0, there: () => 0, most: 1e9 };
    expect(tooMuch(full, moved, false)).toBeUndefined();
  });

  it("remembers of what it has refused only the first sentences", () => {
    const [short, long] = ["Home is gone", "a".repeat(600)];
    const cut = (...wrong: string[]): string[] => {
      forgetMost(wrong);
      return wrong;
    };
    expect(cut()).toEqual([]);
    expect(cut(short, long)).toEqual([short, long]);
    expect(cut(short, long, long, short)).toEqual([short, long]);
    expect(cut(long + long, short)).toEqual(["This was refused before."]);
  });
});
