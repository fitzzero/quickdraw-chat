// What an open board takes in memory. A server goes by that number, so it may never be much less than what is really
// there. These tests look at the heap itself, because a number can only be compared with that.
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { type Box, type Change, entries } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Sent } from "@fitzzero/quickdraw-ui/board";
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
const SIDES = ["behind", "in front of", "right of", "left of", "above", "below"] as const;
/** A page of boxes that each stand beside six others, whose names are in other letters. */
const besideOthers = (name: string): Change =>
  page(name, [
    ...SIDES.map((side) => ({ name: `д ${side}` })),
    ...range(330).map((k) => ({
      name: `${String(k)}x`,
      near: SIDES.map((side) => ({ side, to: `${name}.д ${side}`, by: k + 1 })),
    })),
  ]);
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
    const names = longNames(97, "a");
    draw([
      {
        do: "add",
        box: chain(
          names,
          range(160).map((k) => ({ name: `${String(k)}x` })),
        ),
      },
    ]);
    for (const k of range(20)) {
      const some = range(8).map((j) => 8 * k + j);
      draw(
        some.map((j) => ({
          do: "rename",
          box: `${names.join(".")}.${String(j)}x`,
          name: `N${String(j)}`,
        })),
      );
    }
  },
  "with boxes beside others": (draw) => {
    for (const name of PAGES.slice(0, 10)) draw([besideOthers(name)]);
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

/** Draws all of that on a new board, and says what it takes then: really, and as the server counts it. */
function weigh(act: (draw: Draw) => void): { readonly real: number; readonly counted: number } {
  const before = heap();
  const drawing = new Drawing({ n: 0, text: "", beside: {} }, new Space([new Map()], 1e12));
  drawing.room.patience = Infinity;
  let count = 0;
  act((changes, beside) => {
    count += 1;
    const sent = { id: String(count), page: "ada", at: drawing.room.n, changes };
    // A copy, as it comes over the line. So nothing in it is there anyway
    drawing.take(structuredClone({ ...sent, ...(beside && { beside }) }), ADA);
  });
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
      expect(counted).toBeGreaterThan(0.9 * real - 100_000);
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
