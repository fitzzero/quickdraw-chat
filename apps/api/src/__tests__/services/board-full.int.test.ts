// Whoever has more than their part of the memory for open boards, over real sockets, on servers with little of it.
// What they draw then stays on their page and arrives later, and all others draw on. How boards open and close is in
// `board-space.int.test.ts`.

import type { Change } from "@fitzzero/quickdraw-ui/bones";
import { testPrisma } from "@project/db/testing";
import { isNoRoom } from "@project/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { boards } from "../../services/board/rooms.js";
import { agent, user } from "../utils/app.js";
import { otherServer } from "../utils/other-server.js";
import {
  agreed,
  boardOf,
  drawingOf,
  HOME,
  inHome,
  isThere,
  type Opened,
  pageOf,
  pause,
  people,
  sharesOf,
  SmallServer,
  textOf,
  waits,
  weightOf,
} from "../utils/small-server.js";

/** It says why, and what helps. */
const NO_MORE = /no room for more on this board right now.*try again in a minute/u;

const server = new SmallServer();
afterEach(() => server.end());

/** A page with more words than any stroke can bring, but for one that takes back that somebody has removed it. */
const large = (name: string): readonly Change[][] => [
  [{ do: "add", box: { name, kind: "screen" } }],
  ...[0, 1, 2].map((part) => [
    {
      ...({ do: "add", into: name } as const),
      box: {
        name: `Part ${String(part)}`,
        inside: Array.from({ length: 4 }, (_, k) => {
          return { name: `Text ${String(k)}`, kind: "text", words: "a".repeat(10_000) } as const;
        }),
      },
    },
  ]),
];
/** So many texts of such pages are there. */
const textsIn = (one: Opened): number => textOf(one).match(/a{10000}/gu)?.length ?? 0;
const removes = (box: string): Change[] => [{ do: "remove", box }];

/** Each of these people puts a page somewhere else so often, all of them at once. Their first strokes are from after `n`. */
async function drawOn(id: string, whos: readonly string[], often: number, n: number) {
  await Promise.all(
    whos.map(async (who, k) => {
      const line = await server.as(who);
      const { boardService } = line.call;
      const page = `on ${String(n)} ${String(k)}`;
      await boardService.enter({ id, page });
      let at = n;
      for (let j = 0; j < often; j += 1) {
        const beside = { places: { "Page 1": [k, j] as const } };
        const sent = { id: `${page} ${String(j)}`, page, at, changes: [], beside };
        ({ n: at = at } = await boardService.stroke({ id, sent }));
      }
      line.close();
    }),
  );
}

/**
 * Two others have a small board each, and Ada draws on hers until there's only a quarter left. Or Ben does, who
 * may draw there. On a larger server, there are more others. `first` are strokes on another page of hers.
 */
async function full({
  small = 4,
  many = 2,
  isBen = false,
  first = [] as readonly Change[][],
} = {}) {
  const app = await server.start(small);
  const [ada = "", ben = "", ...cleos] = await people(
    ...["Ada", "Ben"],
    ...Array.from({ length: many }, (_, k) => `Cleo ${String(k)}`),
  );
  const id = await boardOf(
    ada,
    Object.fromEntries([ben, ...cleos].map((one) => [one, "Moderate" as const])),
  );
  const others = await Promise.all(cleos.map((one) => server.own(one)));
  const adas = await server.comes(id, isBen ? ben : ada);
  const before = first.length > 0 ? await server.comes(id, ada) : adas;
  for (const changes of first) before.page.draw(changes);
  await isThere(before);
  for (let k = 1; weightOf(id) + many <= 0.75 * small + 0.01; k += 1) {
    adas.page.draw([pageOf(`Page ${String(k)}`, 75 * (small / 4))]);
    await isThere(adas);
  }
  return { app, id, ada, ben, cleos, before, adas, others };
}

describe("whoever has removed a large page by mistake", () => {
  it("gets it back also after a while without a line, when the others have drawn hundreds of strokes since", async () => {
    await server.start(16);
    const [ada = "", ...others] = await people("Ada", "Ben", "Cleo", "Dan", "Eve", "Fay", "Gus");
    const id = await boardOf(ada, Object.fromEntries(others.map((one) => [one, "Moderate"])));
    const [adas, bens] = [await server.comes(id, ada), await server.comes(id, others[0] ?? "")];
    for (const changes of [[pageOf("Page 1", 9)], ...large("One"), removes("One")]) {
      adas.page.draw(changes);
    }
    await agreed(adas, bens);
    await drawOn(id, others, 50, bens.page.copy.n);
    server.loses(adas);
    adas.page.undo();
    await drawOn(id, others, 25, bens.page.copy.n);
    server.finds(adas);
    await agreed(adas, bens);
    expect([adas.page.said, adas.page.refusals, textsIn(bens)]).toEqual([[], [], 12]);
  });
});

describe("whoever has more than a quarter", () => {
  it("keeps on their page what they draw then, and it arrives once there's room", async () => {
    const { id, adas, others } = await full();
    adas.page.draw([HOME]);
    await waits(adas);
    const { comes: often } = adas.page;
    for (const name of ["First", "Second"]) adas.page.draw([inHome(name)]);
    await pause(400);
    expect(adas.page.wire.hasUnsent).toBe(true);
    expect(await drawingOf(id)).not.toContain("Home");
    // Everybody else draws on
    for (const one of others) one.page.draw([HOME, inHome("Theirs")]);
    await Promise.all(others.map(isThere));

    others[1]?.page.close();
    await isThere(adas);
    expect(adas.page.isWaiting).toBe(false);
    expect(textOf(adas)).toMatch(/Home: screen.*\n {2}First\n {2}Second/u);
    expect(adas.page.said).toEqual([]);
    // It has stayed at the board all the time, so nothing had to come anew
    expect(adas.page.comes).toBe(often);
  });

  it("waits also when they only put a page somewhere else", async () => {
    const { id, ada, adas, others } = await full();
    adas.page.draw([], { places: { "Page 1": [900, 800] } });
    await waits(adas);
    others[1]?.page.close();
    await isThere(adas);
    const { page } = await server.comes(id, ada);
    expect(page.copy.places.get("Page 1")).toEqual([900, 800]);
  });

  it("can still take something away, and that makes room", async () => {
    const { adas } = await full();
    // A stroke that waits stands in the way of the next one. So this is another page of hers
    adas.page.draw([{ do: "remove", box: "Page 1" }]);
    await isThere(adas);
    expect(adas.page.isWaiting).toBe(false);
    expect(textOf(adas)).not.toContain("Page 1:");
  });

  it("waits no longer once they may not draw there any more, and reads why", async () => {
    const { app, id, ada, ben, adas: bens } = await full({ isBen: true });
    bens.page.draw([HOME]);
    await waits(bens);
    await app.as(user(ada)).boardService.setLevel({ id, userId: ben, level: "Read" });
    await isThere(bens);
    expect([bens.page.isWaiting, bens.page.canDraw]).toEqual([false, false]);
    expect(bens.page.said).toHaveLength(1);
    expect(textOf(bens)).not.toContain("Home");
  });

  it("isn't somebody else at the same board", async () => {
    const { id, adas, ben } = await full();
    adas.page.draw([HOME]);
    await waits(adas);
    const bens = await server.comes(id, ben);
    for (const name of ["Bens", "Next"]) {
      bens.page.draw([{ do: "add", box: { name, kind: "screen" } }]);
      await isThere(bens);
    }
    await vi.waitFor(() => {
      expect(textOf(adas)).toContain("Next");
    });
    expect([adas.page.isWaiting, bens.page.isWaiting]).toEqual([true, false]);
    // each stroke counts for whoever has drawn it
    expect(sharesOf(id)[ben]).toBeGreaterThan(0);
    expect(sharesOf(id)[ben]).toBeLessThan(0.1);
  });

  it("keeps it also when the server starts again meanwhile, or another one has drawn", async () => {
    const { id, ada, adas } = await full();
    adas.page.draw([HOME]);
    await waits(adas);
    adas.page.draw([inHome("Hers")]);
    const there = await otherServer(id);
    await there.draw({ do: "add", box: { name: "There", kind: "screen" } });
    await vi.waitFor(() => {
      expect(textOf(adas)).toContain("There");
    }, 8_000);
    server.loses(adas);
    await server.stop();
    // The next one has room for four boards, and others are quicker
    await server.start(4);
    const quicker: Opened[] = [];
    for (const one of await people("Eve", "Fay", "Gus", "Hal")) quicker.push(await server.own(one));
    server.finds(adas);
    await waits(adas);
    for (const { page } of quicker.slice(1)) page.close();
    await isThere(adas);
    expect(adas.page.said).toEqual([]);
    const again = await server.comes(id, ada);
    await agreed(adas, again);
    for (const name of ["Page 1", "Page 2", "Hers", "There"]) {
      expect(textOf(again)).toContain(name);
    }
  });

  it.each([
    ["what they take back", false],
    ["what they take back comes first", true],
  ])(
    "keeps it also when the others draw hundreds of strokes meanwhile, and %s",
    async (_what, isLater) => {
      // One page of hers has removed two others by mistake, and on another one she draws
      const first = [...large("One"), ...large("Two"), removes("One"), removes("Two")];
      const all = await full({ small: 28, many: 11, first });
      const { id, ben, cleos, others, before: mistaken, adas: draws } = all;
      mistaken.page.undo();
      mistaken.page.undo();
      draws.page.draw([{ do: "add", into: "Page 2", box: { name: "Hers" } }]);
      await Promise.all([waits(mistaken), waits(draws)]);
      draws.page.draw([HOME]);
      // Her board gets lighter as it forgets her old strokes, and others take that room
      for (const one of cleos.slice(0, 3)) others.push(await server.own(one));
      const bens = await server.comes(id, ben);
      bens.page.draw([{ do: "rename", box: "Page 2", name: "Second" }]);
      await isThere(bens);
      // The server only knows the last 400, and does none that somebody has made before those
      const { n } = bens.page.copy;
      await drawOn(id, cleos.slice(0, 7), 60, n);
      await vi.waitFor(() => {
        expect([mistaken, draws].map(({ page }) => page.copy.n)).toEqual([n + 420, n + 420]);
      }, 8_000);
      expect([mistaken, draws].map(({ page }) => page.isWaiting)).toEqual([true, true]);
      if (isLater) server.loses(draws);
      for (const { page } of others) page.close();
      if (isLater) {
        // Two large pages come back at once. With all that the board keeps of them, that's more than one can have
        await agreed(mistaken, bens);
        await boards().at(id)?.store();
        expect(weightOf(id)).toBeGreaterThan(14);
        server.finds(draws);
      }
      await agreed(mistaken, draws, bens);
      for (const { page } of [mistaken, draws])
        expect([page.said, page.refusals]).toEqual([[], []]);
      expect(textOf(bens)).toMatch(/^Second: screen(\n .*)*\n {2}Hers$/mu);
      expect(textOf(bens)).toContain("Home: screen");
      expect(textsIn(bens)).toBe(24);
    },
  );

  it("never gets what is left for the others, with however many boards", async () => {
    await server.start(6);
    const [eve = "", ben = ""] = await people("Eve", "Ben");
    const hers = [await server.own(eve), await server.own(eve), await server.own(eve)];
    const all = (): number => hers.reduce((sum, { id }) => sum + weightOf(id), 0);
    let most = 0;
    for (let k = 0; k < 8; k += 1) {
      for (const { page } of hers) {
        if (!page.isWaiting) page.draw([pageOf(`Page ${String(k)}`, 125)]);
      }
      await vi.waitFor(() => {
        expect(hers.every(({ page }) => page.isDone || page.isWaiting)).toBe(true);
      }, 8_000);
      most = Math.max(most, all());
    }
    expect(hers.some(({ page }) => page.isWaiting)).toBe(true);
    // It's asked before each stroke, so the last one can take a little more
    expect(most).toBeGreaterThan(4.2);
    expect(most).toBeLessThan(5);
    const bens = await server.own(ben);
    bens.page.draw([HOME, inHome("Bens"), pageOf("Large", 125)]);
    await isThere(bens);
    expect([bens.page.isWaiting, bens.page.said]).toEqual([false, []]);
  });

  it("hears it with a word as well, and can send the same one again later", async () => {
    const { app, id, ada, others } = await full();
    const { call } = await app.connect(user(ada));
    const word = { id: "w", thread: "t", says: "Is that all?" };
    const no = await call.boardService.say({ id, word }).catch((error: unknown) => error);
    expect([isNoRoom(no), String(no)]).toEqual([true, expect.stringMatching(NO_MORE)]);
    expect(await testPrisma.boardWord.count()).toBe(0);
    others[1]?.page.close();
    await vi.waitFor(() => call.boardService.say({ id, word }), 8_000);
    await call.boardService.say({ id, word });
    expect(await testPrisma.boardWord.count()).toBe(1);
  });

  it("hears it as an agent, whose lines are drawn with the next call", async () => {
    const { app, id, ada, others } = await full();
    const { boardService } = app.as(agent(ada));
    const { at } = await boardService.read({ id, agent: "a" });
    const draws = () => boardService.change({ id, agent: "a", at, lines: "add Home: screen" });
    const no = await draws().catch((error: unknown) => error);
    expect([isNoRoom(no), String(no)]).toEqual([true, expect.stringMatching(NO_MORE)]);
    others[1]?.page.close();
    const { says } = await vi.waitFor(draws, 8_000);
    expect(says).toContain("new Home");
  });
});
