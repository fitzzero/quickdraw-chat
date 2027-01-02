// What an open board takes in memory. A server goes by that number, so it may never be much less than what is really
// there. These tests look at the heap itself, because a number can only be compared with that.
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { type Box, type Change, entries } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Sent } from "@fitzzero/quickdraw-ui/board";
import { boardContract } from "@project/shared";
import { describe, expect, it } from "vitest";
import { Drawing } from "./drawing.js";
import { drawingAt } from "./pins.js";
import { Space } from "./space.js";

setFlagsFromString("--expose-gc");
/** What is in use right now, once everything has gone that nobody has any more. */
function heap(): number {
  for (let k = 0; k < 3; k += 1) runInNewContext("gc()");
  return process.memoryUsage().heapUsed;
}

const ADA = { id: "ada", name: "Ada" };
const range = (many: number): number[] => Array.from({ length: many }, (_, k) => k);
/** Boxes in each other, with others in the innermost one. */
const chain = ([name = "", ...others]: readonly string[], inside: readonly Box[]): Box => ({
  ...{ name, inside: others.length === 0 ? inside : [chain(others, inside)] },
});
/** So many names that are as long as names can be. */
const longNames = (many: number, first: string): string[] =>
  range(many).map((k) => String.fromCodePoint((first.codePointAt(0) ?? 0) + (k % 26)).repeat(110));

type Draw = (changes: readonly Change[], beside?: Sent["beside"]) => void;
const page = (name: string, inside: readonly Box[] = []): Change => ({
  ...{ do: "add", box: { name, kind: "screen", inside } },
});
const HOME = page("Home", [{ name: "Menu" }]);
const PAGES = range(500).map((k) => `Page ${String(k)}`);
/** Six boxes whose names are a letter each, and on which side of them another one stands. */
const SIDES = [
  ["behind", "Д"],
  ["in front of", "Е"],
  ["right of", "Ж"],
  ["left of", "З"],
  ["above", "И"],
  ["below", "К"],
] as const;
/** A page of boxes that each stand beside all of those. That's little to say, and more can't be in one stroke. */
const besideOthers = (name: string): Change =>
  page(name, [
    ...SIDES.map(([, other]) => ({ name: other })),
    ...range(330).map((k) => ({
      name: `${String(k)}x`,
      near: SIDES.map(([side, other]) => ({ side, to: `${name}.${other}` })),
    })),
  ]);
/** A page of choices that each have as many short answers as a choice can have. The same text again would take nothing. */
function manyAnswers(name: string): Change {
  let last = PAGES.indexOf(name) * 40 * 199;
  return page(
    name,
    range(40).map((k) => ({
      ...{ name: `${String(k)}x`, kind: "choice", words: "Any" },
      moreWords: range(199).map(() => (last += 1).toString(36)),
    })),
  );
}
/** Somebody draws a page, removes it, and draws the next one. The board keeps each for whoever wants it back. */
function comesAndGoes(draw: Draw, each: (name: string) => Change): void {
  for (const name of PAGES.slice(0, 40)) {
    draw([each(name)]);
    draw([{ do: "remove", box: name }]);
  }
}

/** What people do again and again, and what takes a lot although it says little. */
const KINDS: Record<string, (draw: Draw) => void> = {
  "whose pages are put somewhere else": (draw) => {
    for (const k of range(5)) draw(PAGES.slice(100 * k, 100 * (k + 1)).map((name) => page(name)));
    for (const k of range(80)) {
      // Not always the same ones first
      const names = [...PAGES.slice(6 * k), ...PAGES.slice(0, 6 * k)];
      draw([], { places: Object.fromEntries(names.map((name, j) => [name, [k, j]])) });
    }
  },
  "with boxes far in others": (draw) => {
    draw([
      {
        do: "add",
        box: chain(
          longNames(97, "д"),
          range(400).map((k) => ({ name: `${String(k)}x` })),
        ),
      },
    ]);
  },
  "whose boxes far in others get names": (draw) => {
    const names = longNames(5, "д");
    const called = (k: number, turn: number): string => `${String(k)}x${String(turn)}`;
    const boxes = range(40).map((k) => ({ name: called(k, 0) }));
    draw([{ do: "add", box: chain(names, boxes) }]);
    for (const turn of range(60)) {
      const at = (k: number): string => [...names, called(k, turn)].join(".");
      draw(range(40).map((k) => ({ do: "rename", box: at(k), name: called(k, turn + 1) })));
    }
  },
  "on which somebody does one small thing after the other": (draw) => {
    draw([
      page(
        "Home",
        range(200).map((k) => ({ name: `${String(k)}x` })),
      ),
    ]);
    for (const k of range(400)) {
      const facts = { kind: "text", words: `Words ${String(k)}` } as const;
      draw([{ do: "set", box: `Home.${String(k % 200)}x`, facts }]);
    }
  },
  "with boxes beside others": (draw) => {
    for (const name of PAGES.slice(0, 10)) draw([besideOthers(name)]);
  },
  "with choices that have many answers": (draw) => {
    for (const name of PAGES.slice(0, 10)) draw([manyAnswers(name)]);
  },
  "whose pages of choices with many answers come and go": (draw) => {
    comesAndGoes(draw, manyAnswers);
  },
  "whose pages of boxes beside others come and go": (draw) => {
    comesAndGoes(draw, besideOthers);
  },
  "whose pages with words in other letters come and go": (draw) => {
    const words = "д".repeat(10_000);
    const texts = range(9).map((k) => ({ name: `${String(k)}x`, kind: "text", words }) as const);
    comesAndGoes(draw, (name) => page(name, texts));
  },
  "with a walk whose step changes": (draw) => {
    const names = longNames(16, "a");
    draw([{ do: "add", box: chain(names, []) }]);
    const shows = range(50).map(() => names.join("."));
    for (const k of range(100))
      draw([], { notes: [{ id: "step", says: String(k), step: { n: 1, shows } }] });
  },
  "on which something goes that isn't there": (draw) => {
    draw([HOME]);
    const far = longNames(99, "д").join(".");
    for (const k of range(80)) {
      const nowhere = range(8).map((j) => [`${far}.${String(k)} ${String(j)}`, null] as const);
      draw([], { places: { Home: [k, k], ...Object.fromEntries(nowhere) } });
    }
  },
  "that has refused hundreds of strokes": (draw) => {
    draw([HOME]);
    const [name = ""] = longNames(1, "д");
    for (const k of range(400)) {
      draw(range(20).map((j) => ({ do: "remove", box: `${name}${String(k)} ${String(j)}` })));
    }
  },
};

/** A stroke as the server gets it: over the line, and then through the contract. So nothing in it is there anyway. */
function overTheLine(sent: Sent): Sent {
  const line = JSON.stringify({ id: "one", sent });
  return boardContract.methods.stroke.input.parse(JSON.parse(line)).sent;
}
/** Draws all of that on a new board, and says what it takes then: really, and as the server counts it. */
function weigh(act: (draw: Draw) => void): { readonly real: number; readonly counted: number } {
  const before = heap();
  const drawing = new Drawing({ n: 0, text: "", beside: {} }, new Space([new Map()], 1e12));
  drawing.room.patience = Infinity;
  let count = 0;
  act((changes, beside) => {
    count += 1;
    const sent = { id: String(count), page: "ada", at: drawing.room.n, changes };
    drawing.take(overTheLine({ ...sent, ...(beside && { beside }) }), ADA);
  });
  // Node 24 only has the parts of a long address, until the server looks for a box by it
  expect(entries(drawing.room.tree).some(({ path }) => path.startsWith("Nobody."))).toBe(false);
  const real = heap() - before;
  return { real, counted: drawing.weight };
}

describe("what a board takes in memory", () => {
  it.each(Object.entries(KINDS))(
    "is what the server counts, or a little less, for one %s",
    (_kind, act) => {
      // The first time, there's also what the code itself takes. And what was drawn last isn't gone at once
      weigh(act);
      weigh((draw) => {
        draw([HOME]);
      });
      const { real, counted } = weigh(act);
      expect(real).toBeGreaterThan(500_000);
      expect(counted).toBeGreaterThan(0.9 * real - 50_000);
      expect(counted).toBeLessThan(3 * real + 200_000);
    },
  );

  it("doesn't grow when somebody looks at the drawings from before", () => {
    const room = new Room(undefined, Date.now);
    const draw = (id: number, change: Change): void => {
      room.take({ id: String(id), page: "ada", at: room.n, changes: [change] }, ADA);
    };
    draw(
      0,
      page(
        "Home",
        range(1_500).map((k) => ({ name: `Box ${String(k)}` })),
      ),
    );
    for (const k of range(100)) draw(k + 1, { do: "remove", box: `Home.Box ${String(k)}` });
    const before = heap();
    let boxes = 0;
    for (const k of range(100)) boxes += entries(drawingAt(room, k + 1) ?? room.tree).length;
    expect(boxes).toBeGreaterThan(100 * 1_400);
    expect(heap() - before).toBeLessThan(2_000_000);
  });
});
