// How much of the server all open boards can have together. Over real sockets, on servers with little memory, so
// that all of it is soon in use. What counts: nothing that was drawn gets lost by it, and whoever waits makes no
// work for the others. What somebody draws who has a lot already is in `board-full.int.test.ts`.

import { expectBudget } from "@fitzzero/quickdraw-core/testing";
import { Room, type Start } from "@fitzzero/quickdraw-ui/board";
import type { Box } from "@fitzzero/quickdraw-ui/bones";
import { testDb, testPrisma } from "@project/db/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { boards } from "../../services/board/rooms.js";
import { Talk } from "../../services/board/talk.js";
import { LEAST, weightOfRow } from "../../services/board/weight.js";
import { agent, type ApiConnection, user } from "../utils/app.js";
import { addThreads } from "../utils/board-threads.js";
import { otherServer, writeRow } from "../utils/other-server.js";
// ── quickdraw-game:start ──
import { createTestUser } from "../factories/user-factory.js";
// ── quickdraw-game:end ──
import {
  agreed,
  boardOf,
  drawingOf,
  HOME,
  inHome,
  isEmpty,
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

const server = new SmallServer();
afterEach(() => server.end());

const isOpen = (id: string): boolean => boards().at(id) !== undefined;
/** Whoever was about to come to this board was so long ago. So a test needn't wait for that, or be quick. */
function cameLongAgo(id: string): void {
  Reflect.set(boards().at(id) ?? {}, "awaited", 0);
}

const ADA = { id: "ada", name: "Ada" };
/** A board with so many pages, and so many boxes on each. */
function large(pages: number, boxes = 1_500): Room {
  const room = new Room(undefined, Date.now);
  // On a busy computer, one can take more than a second
  room.patience = Infinity;
  for (let k = 0; k < pages; k += 1) {
    const changes = [pageOf(`Page ${String(k)}`, boxes)];
    room.take({ id: String(k), page: "ada", at: k, changes }, ADA);
  }
  return room;
}
/** One with so many long remarks. */
function withRemarks(many: number): Start {
  const room = new Room(undefined, Date.now);
  for (let k = 0; k < many; k += 1) {
    const beside = { notes: [{ id: String(k), says: "a".repeat(10_000) }] };
    room.take({ id: String(k), page: "ada", at: k, changes: [], beside }, ADA);
  }
  return room.start();
}
/** One with so many boxes that lie in 90 others, all with long names. */
function farIn(many: number): Start {
  const room = new Room(undefined, Date.now);
  const inside: Box[] = Array.from({ length: many }, (_, k) => ({ name: `Box ${String(k)}` }));
  let box: Box = { name: "In", inside };
  for (let k = 0; k < 90; k += 1) box = { name: `${"n".repeat(100)} ${String(k)}`, inside: [box] };
  room.take({ id: "far", page: "ada", at: 0, changes: [{ do: "add", box }] }, ADA);
  return room.start();
}

describe("when all of the memory for open boards is in use", () => {
  it("one more opens for whoever has less than a quarter, and later for the others", async () => {
    await server.start(4);
    const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
    const hers = [await server.own(ada), await server.own(ada), await server.own(ada)] as const;
    const fourth = await server.open(await boardOf(ada), ada);
    await waits(fourth);
    const bens = await server.own(ben);
    bens.page.draw([HOME]);
    await isThere(bens);
    const cleos = await server.open(await boardOf(cleo), cleo);
    await waits(cleos);
    // Whoever is there already notices nothing, and one more page can come to them
    hers[0].page.draw([HOME]);
    await agreed(await server.comes(hers[0].id, ada), hers[0]);

    // She closes two, and then there's room for both who wait
    for (const { page } of hers.slice(1)) page.close();
    await Promise.all([isThere(cleos), isThere(fourth)]);
    expect([cleos, fourth].map(({ page }) => page.isWaiting)).toEqual([false, false]);
    expect(hers.map(({ id }) => isOpen(id))).toEqual([true, false, false]);
  });

  it("the one goes first that nobody has been at for longest, with all that was drawn", async () => {
    await server.start(3);
    const [ada = "", ben = "", cleo = "", dan = "", eve = ""] = await people(
      ...["Ada", "Ben", "Cleo", "Dan", "Eve"],
    );
    const all = [await server.own(ada), await server.own(ben), await server.own(cleo)] as const;
    for (const one of all) one.page.draw([HOME, inHome("Last")]);
    await Promise.all(all.map(isThere));
    for (const k of [1, 0, 2] as const) {
      const { page } = all[k];
      page.close();
      // Its connection ends a moment later, and until then somebody is still there
      await vi.waitFor(() => {
        expect(page.socket?.connected ?? false).toBe(false);
      });
      await pause(30);
    }
    const areOpen = (): boolean[] => all.map(({ id }) => isOpen(id));
    expect(areOpen()).toEqual([true, true, true]);
    await server.own(dan);
    expect(areOpen()).toEqual([true, false, true]);
    await server.own(eve);
    expect(areOpen()).toEqual([false, false, true]);
    // and it's all there when somebody opens one of them again
    expect(await drawingOf(all[1].id)).toContain("Last");
    expect(textOf(await server.comes(all[0].id, ada))).toContain("Last");
  });

  it("none goes that can't be stored, so nothing on it gets lost", async () => {
    await server.start(1);
    const [ada = "", ben = ""] = await people("Ada", "Ben");
    const { id, ...adas } = await server.own(ada);
    adas.page.draw([HOME]);
    await isThere(adas);
    const store = vi.spyOn(testDb.board, "updateMany").mockRejectedValue(new Error("It's away"));
    adas.page.close();
    const bens = await server.open(await boardOf(ben), ben);
    await waits(bens);
    await vi.waitFor(() => {
      expect(store.mock.calls.length).toBeGreaterThan(3);
    });
    expect([isOpen(id), await drawingOf(id)]).toEqual([true, ""]);
    store.mockRestore();
    await isThere(bens);
    expect(isOpen(id)).toBe(false);
    expect(await drawingOf(id)).toContain("Home");
  });

  it("others go in between when somebody opens many at once", async () => {
    await server.start(40);
    const [eve = "", ben = ""] = await people("Eve", "Ben");
    const hers = [await boardOf(eve), await boardOf(eve), await boardOf(eve)];
    const his = await boardOf(ben);
    // Her first one takes until he is in. By the clock alone, a slow connection could make him the last
    let goesOn = (): void => undefined;
    const takesLong = new Promise<void>((resolve) => {
      goesOn = resolve;
    });
    const read = vi.spyOn(Talk.prototype, "load").mockReturnValueOnce(takesLong);
    const order: string[] = [];
    const opens = async (id: string, who: string): Promise<void> => {
      await boards().load(id, { principal: user(who) }, () => Promise.resolve());
      order.push(id);
    };
    const all = Promise.all(hers.map((id) => opens(id, eve)));
    await vi.waitFor(() => {
      expect(read).toHaveBeenCalledOnce();
    });
    await opens(his, ben);
    // His one opens beside her first one, and her others one after the other
    expect(read).toHaveBeenCalledTimes(2);
    expect(order).toEqual([his]);
    goesOn();
    await all;
    expect(order).toEqual([his, ...hers]);
  });

  it("nobody waits for somebody else's board that takes long to open, and it counts already", async () => {
    await server.start(2);
    const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
    let goesOn = (): void => undefined;
    const takesLong = new Promise<void>((resolve) => {
      goesOn = resolve;
    });
    const load = vi.spyOn(Talk.prototype, "load").mockReturnValueOnce(takesLong);
    const adas = await server.open(await boardOf(ada), ada);
    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledOnce();
    });
    await server.own(ben);
    const cleos = await server.open(await boardOf(cleo), cleo);
    await waits(cleos);
    expect(adas.page.isDone).toBe(false);
    goesOn();
    await isThere(adas);
    expect(cleos.page.isWaiting).toBe(true);
  });

  it("whoever opens the same board as somebody else gets the same one, or hears only their own no", async () => {
    await server.start(3);
    const [eve = "", ada = "", ben = ""] = await people("Eve", "Ada", "Ben");
    for (let k = 0; k < 2; k += 1) await server.own(eve);
    const id = await boardOf(ada, { [ben]: "Read", [eve]: "Read" });
    const load = (userId: string) =>
      boards().load(id, { principal: user(userId) }, () => Promise.resolve());
    const [eves, adas, bens] = await Promise.allSettled([load(eve), load(ada), load(ben)]);
    expect([eves, adas, bens].map(({ status }) => status)).toEqual([
      ...["rejected", "fulfilled", "fulfilled"],
    ]);
    expect(adas).toEqual(bens);
    // and now it's open for her as well
    expect(await load(eve)).toBe(boards().at(id));
  });

  it("whoever loads their page again finds their board, also when somebody else waits", async () => {
    await server.start(1, { comes: 60_000 });
    const [ada = "", ben = ""] = await people("Ada", "Ben");
    const { id, page } = await server.own(ada);
    const board = boards().at(id);
    const bens = await server.open(await boardOf(ben), ben);
    await waits(bens);
    cameLongAgo(id);
    page.close();
    await isEmpty(id);
    // He asks some more times meanwhile
    await pause(200);
    const again = await server.comes(id, ada);
    expect([boards().at(id) === board, bens.page.isWaiting]).toEqual([true, true]);
    again.page.close();
    await isEmpty(id);
    cameLongAgo(id);
    await isThere(bens);
  });

  it("whoever comes while somebody else opens the board loses nothing", async () => {
    // Ada has heard her last stroke from the older server
    await server.start(40);
    const [ada = "", ben = ""] = await people("Ada", "Ben");
    const id = await boardOf(ada, { [ben]: "Moderate" });
    const adas = await server.comes(id, ada);
    adas.page.draw([HOME, inHome("Old")]);
    await isThere(adas);
    await boards().at(id)?.store();
    const select = { n: true, drawing: true, beside: true } as const;
    const rowOf = () => testDb.board.findUniqueOrThrow({ where: { id }, select });
    const early = await rowOf();
    adas.page.draw([inHome("Answered")]);
    await isThere(adas);
    server.loses(adas);
    await server.stop();
    const late = await rowOf();
    expect(late.n).toBeGreaterThan(early.n);

    // The newer one reads the board for Ben before that is stored, and then the threads take a while
    await testPrisma.board.update({ where: { id }, data: early });
    await server.start(40);
    let goesOn = (): void => undefined;
    const takesLong = new Promise<void>((resolve) => {
      goesOn = resolve;
    });
    const load = vi.spyOn(Talk.prototype, "load").mockReturnValueOnce(takesLong);
    const bens = await server.open(id, ben);
    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledOnce();
    }, 8_000);
    await testPrisma.board.update({ where: { id }, data: late });

    // Now she comes, with something that she has drawn without a line
    adas.page.draw([inHome("Hers")]);
    const comes = vi.spyOn(boards(), "load");
    server.finds(adas);
    await vi.waitFor(() => {
      expect(comes).toHaveBeenCalled();
    }, 8_000);
    await pause(200);
    goesOn();
    await agreed(adas, bens);
    expect(adas.page.said).toEqual([]);
    expect(textOf(adas)).toMatch(/ {2}Old\n {2}Answered\n {2}Hers/u);
  });

  it.each<[what: string, fill: (id: string, by: string) => Promise<void>, atMost: number]>([
    ["boxes", (id) => writeRow(id, large(3).start()), 1.6],
    ["remarks", (id) => writeRow(id, withRemarks(40)), 5],
    ["threads", (id, by) => addThreads(id, by, 60), 1.6],
  ])("what one with many %s takes is known before it's read", async (_what, fill, atMost) => {
    await server.start(40);
    const [ada = ""] = await people("Ada");
    const id = await boardOf(ada);
    await fill(id, ada);
    const before = ((await weightOfRow(testDb, id)) ?? 0) / LEAST;
    await server.comes(id, ada);
    // more than what any board counts for
    expect(weightOf(id)).toBeGreaterThan(1.5);
    expect(before / weightOf(id)).toBeGreaterThan(0.95);
    expect(before / weightOf(id)).toBeLessThan(atMost);
  });

  it("one that takes more than the database can know waits, too, and is read only once for that", async () => {
    await server.start(4);
    const [ada = "", ben = ""] = await people("Ada", "Ben");
    const bens = await server.own(ben);
    const id = await boardOf(ada);
    await writeRow(id, farIn(100));
    // As far as the database knows, it's a small one
    expect(((await weightOfRow(testDb, id)) ?? 0) / LEAST).toBeLessThan(1);
    const find = vi.spyOn(testDb.board, "findUnique");
    const adas = await server.open(id, ada);
    await waits(adas);
    await pause(400);
    const read = find.mock.calls.filter(([{ select }]) => select?.drawing === true);
    expect([read.length, adas.page.isWaiting, isOpen(id)]).toEqual([1, true, false]);
    // Where there's no other one, any board opens
    bens.page.close();
    await isThere(adas);
    expect(weightOf(id)).toBeGreaterThan(4);
  });

  it("a board opens with six small questions to the database", async () => {
    // and with one more on a slow computer
    const app = await server.start(1, { soon: 60_000 });
    const [ada = ""] = await people("Ada");
    const id = await boardOf(ada);
    const { call } = await app.connect(user(ada));
    await call.boardService.list({});
    await expectBudget(() => call.boardService.enter({ id, page: "p" }), {
      name: "a page that comes to a board which isn't open",
    });
  });

  it("a board always opens where there's none, however large it is", async () => {
    await server.start(1);
    const [ada = ""] = await people("Ada");
    const id = await boardOf(ada);
    await writeRow(id, large(3).start());
    const { page, line } = await server.comes(id, ada);
    expect(weightOf(id)).toBeGreaterThan(1.5);
    // It can only get smaller on such a server
    page.draw([pageOf("More", 1_500)]);
    await isThere({ page, line });
    expect(page.said).toEqual([expect.stringMatching(/too much for this board/u)]);
    page.draw([{ do: "remove", box: "Page 1" }]);
    await isThere({ page, line });
    expect(page.said).toHaveLength(1);
    expect(textOf({ page, line })).not.toContain("Page 1:");
  });
});

/** They all open boards and draw on them, until each of them has to wait. Answers their last pages. */
async function takeAll(whos: readonly string[]): Promise<Opened[]> {
  return Promise.all(
    whos.map(async (who) => {
      for (;;) {
        const one = await server.open(await boardOf(who), who);
        for (let k = 0; k < 3; k += 1) one.page.draw([pageOf(`Page ${String(k)}`, 150)]);
        await vi.waitFor(() => {
          expect(one.page.isDone || one.page.isWaiting).toBe(true);
        }, 8_000);
        if (one.page.isWaiting) return one;
      }
    }),
  );
}

describe("while some take all the room that they get", () => {
  it("two together leave some, and whoever has none yet opens a board at once", async () => {
    await server.start(16);
    const [ada = "", ben = "", cleo = "", dan = ""] = await people("Ada", "Ben", "Cleo", "Dan");
    // Alone she gets three quarters. He has less than one after that, so he could take the rest
    const theirs = [...(await takeAll([ada])), ...(await takeAll([ben]))];
    const cleos = await server.own(cleo);
    cleos.page.draw([HOME, inHome("Hers")]);
    await isThere(cleos);
    // With somebody else there, they don't get more of it
    await pause(300);
    const dans = await server.own(dan);
    expect([...theirs, cleos, dans].map(({ page }) => page.isWaiting)).toEqual([
      ...[true, true, false, false],
    ]);
  });

  it("nor do two when the second one opens a single large board", async () => {
    await server.start(8);
    const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
    for (let k = 0; k < 6; k += 1) await server.own(ada);
    const id = await boardOf(ben);
    await writeRow(id, large(1, 750).start());
    // There would be room for it, but then for nobody else
    const takes = ((await weightOfRow(testDb, id)) ?? 0) / LEAST;
    expect(takes).toBeGreaterThan(1.05);
    expect(takes).toBeLessThan(2);
    const bens = await server.open(id, ben);
    await waits(bens);
    const cleos = await server.own(cleo);
    expect([bens, cleos].map(({ page }) => page.isWaiting)).toEqual([true, false]);
  });
  // ── quickdraw-game:start ──

  it("three guests leave as much as one person, and whoever signs in opens a board at once", async () => {
    await server.start(16);
    const guests = await Promise.all(
      ["Gil", "Gus", "Gwen"].map((name) => createTestUser({ name, isGuest: true })),
    );
    const theirs = await takeAll(guests.map(({ id }) => id));
    const [ada = ""] = await people("Ada");
    const adas = [await server.own(ada), await server.own(ada)];
    expect([...theirs, ...adas].map(({ page }) => page.isWaiting)).toEqual([
      ...[true, true, true, false, false],
    ]);
  });
  // ── quickdraw-game:end ──
});

describe("whoever comes back when all of it is in use", () => {
  it.each([
    ["with something on it", [HOME], "Hers"],
    ["that was empty", [], "First"],
  ])("gets into a board %s at once, and nothing gets lost", async (_what, before, name) => {
    // Her line to the older server breaks, and at the newer one others were quicker
    await server.start(4, { open: 300 });
    const [ada = "", ...others] = await people("Ada", "Ben", "Cleo", "Dan", "Eve", "Fay");
    const fay = others.pop() ?? "";
    const { id, ...adas } = await server.own(ada);
    if (before.length > 0) adas.page.draw(before);
    await isThere(adas);
    server.loses(adas);
    adas.page.draw([{ do: "add", box: { name, kind: "screen" } }]);
    await vi.waitFor(() => {
      expect(isOpen(id)).toBe(false);
    }, 8_000);
    for (const one of others) await server.own(one);
    const fays = await server.open(await boardOf(fay), fay);
    await waits(fays);
    server.finds(adas);
    await isThere(adas);
    expect([adas.page.waits, fays.page.isWaiting]).toEqual([[], true]);

    // Now others can draw as much as they like at the older one. This one stores hers in between, as it does
    // after a second, and each of them finds what only the other one has drawn
    const there = await otherServer(id);
    await there.draw({ do: "add", box: { name: "There", kind: "screen" } });
    await boards().at(id)?.store();
    for (let k = 0; k < 420; k += 1) {
      await there.draw({
        do: "rename",
        box: k % 2 ? "Here" : "There",
        name: k % 2 ? "There" : "Here",
      });
    }
    const again = await server.comes(id, ada);
    await agreed(adas, again);
    expect(adas.page.said).toEqual([]);
    expect(textOf(again)).toContain(`${name}: screen`);
    expect(textOf(again)).toContain("There: screen");
  });

  it("waits like everybody else once a quarter more is gone", async () => {
    await server.start(4, { open: 300 });
    const [ada = "", ben = "", ...others] = await people(
      ...["Ada", "Ben", "Cleo", "Dan", "Eve", "Fay"],
    );
    const both = [await server.own(ada), await server.own(ben)] as const;
    for (const one of both) {
      server.loses(one);
      one.page.draw([HOME]);
    }
    await vi.waitFor(() => {
      expect(both.map(({ id }) => isOpen(id))).toEqual([false, false]);
    }, 8_000);
    const theirs: Opened[] = [];
    for (const one of others) theirs.push(await server.own(one));
    server.finds(both[0]);
    await isThere(both[0]);
    server.finds(both[1]);
    await waits(both[1]);
    theirs[0]?.page.close();
    await isThere(both[1]);
    expect(both.map(({ page }) => page.said)).toEqual([[], []]);
  });
});

describe("a board with somebody at it", () => {
  it("never closes: not for a line that breaks, and it doesn't begin anew", async () => {
    await server.start(1, { open: 60_000 });
    const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
    const id = await boardOf(ada, { [ben]: "Moderate" });
    const [adas, bens] = [await server.comes(id, ada), await server.comes(id, ben)];
    adas.page.draw([HOME]);
    await agreed(adas, bens);
    const board = boards().at(id);
    for (const one of [adas, bens]) server.loses(one);
    await vi.waitFor(() => {
      expect(board?.hands()).toEqual([]);
    });
    const other = await server.open(await boardOf(cleo), cleo);
    await waits(other);
    for (const [k, one] of [adas, bens].entries()) one.page.draw([inHome(`Box ${String(k)}`)]);
    await pause(300);
    server.finds(adas);
    await isThere(adas);
    // Ben is still away, and Ada's page says that it closes. So nothing goes for him either
    adas.page.close();
    await pause(300);
    expect(other.page.isWaiting).toBe(true);
    server.finds(bens);
    await isThere(bens);
    expect(boards().at(id)).toBe(board);
    expect([...textOf(bens).matchAll(/Box \d/gu)].map(String).sort()).toEqual(["Box 0", "Box 1"]);
    expect([...adas.page.said, ...bens.page.said]).toEqual([]);
    bens.page.close();
    await isThere(other);
  });

  it("counts for whoever of them has come first, and then for whoever has left last", async () => {
    await server.start(40);
    const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
    const id = await boardOf(ada, { [ben]: "Read", [cleo]: "Moderate" });
    const bens = await server.comes(id, ben);
    const [adas, cleos] = [await server.comes(id, ada), await server.comes(id, cleo)];
    const belongsTo = (who: string): Promise<void> =>
      vi.waitFor(() => {
        expect(sharesOf(id)).toEqual({ [who]: 1 });
      });
    await belongsTo(ben);
    bens.page.close();
    await belongsTo(ada);
    for (const { page } of [cleos, adas]) {
      page.close();
      await pause(100);
    }
    await isEmpty(id);
    await belongsTo(ada);
  });

  it("closes when nobody has come back for long, and whoever does then finds all of it", async () => {
    await server.start(1, { open: 400 });
    const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
    const id = await boardOf(ada, { [ben]: "Moderate" });
    const adas = await server.comes(id, ada);
    adas.page.draw([HOME, inHome("Old")]);
    await isThere(adas);
    const other = await server.open(await boardOf(cleo), cleo);
    await waits(other);
    server.loses(adas);
    adas.page.draw([inHome("Hers"), { do: "rename", box: "Home.Old", name: "Hers too" }]);
    await isThere(other);
    expect(isOpen(id)).toBe(false);

    // Now it's her page that waits, and it keeps what she has drawn
    server.finds(adas);
    await waits(adas);
    adas.page.draw([{ do: "add", into: "Home.Hers", box: { name: "Inside" } }]);
    other.page.close();
    await isThere(adas);
    const bens = await server.comes(id, ben);
    await agreed(adas, bens);
    for (const name of ["Hers", "Hers too", "Inside"]) expect(textOf(bens)).toContain(name);
    expect(adas.page.said).toEqual([]);
  });

  it("is also one at which an agent waits", async () => {
    const app = await server.start(1);
    const [ada = "", ben = ""] = await people("Ada", "Ben");
    const id = await boardOf(ada);
    const { boardService } = app.as(agent(ada));
    const { at } = await boardService.read({ id, agent: "a" });
    const waiting = boardService.wait({ id, agent: "a", at });
    const other = await server.open(await boardOf(ben), ben);
    await waits(other);
    await pause(200);
    expect(isOpen(id)).toBe(true);
    boards().sendAway(ada);
    await expect(waiting).rejects.toThrow();
    await isThere(other);
  });
});

describe("whoever waits", () => {
  /** Enters a board, and answers what the server says when it doesn't let somebody in. */
  const enter = ({ call }: ApiConnection, id: string): Promise<string | undefined> =>
    call.boardService.enter({ id, page: "p" }).then(
      () => undefined,
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );

  it("costs the server two small questions, and nothing of the board is read", async () => {
    const app = await server.start(1);
    const [ada = "", ben = ""] = await people("Ada", "Ben");
    await server.own(ada);
    const theirs = await app.connect(user(ben));
    const id = await boardOf(ben);
    const read = vi.spyOn(testDb.board, "findUnique");
    const ask = async (): Promise<void> => {
      expect(await enter(theirs, id)).toMatch(/no room for this board right now/u);
    };
    await ask();
    await expectBudget(ask, { name: "a page that hears that there's no room" });
    expect(read).not.toHaveBeenCalled();
  });

  it("gets the next answer only a while later, however often they ask", async () => {
    const AGAIN = 1_500;
    const app = await server.start(1, { again: AGAIN });
    const [ada = "", ben = "", cleo = ""] = await people("Ada", "Ben", "Cleo");
    await server.own(ada);
    const [bens, cleos] = [await app.connect(user(ben)), await app.connect(user(cleo))];
    const from = performance.now();
    const took = async (one: ApiConnection, owner: string): Promise<number> => {
      expect(await enter(one, await boardOf(owner))).toMatch(/no room/u);
      return performance.now() - from;
    };
    await took(bens, ben);
    const [second, third, other] = await Promise.all([
      ...[took(bens, ben), took(bens, ben)],
      took(cleos, cleo),
    ]);
    // The first no was after `from`, and each of these is so long after that one
    expect(Math.min(second, third)).toBeGreaterThan(AGAIN - 5);
    // and somebody else has their answer at once
    expect(other).toBeLessThan(Math.min(second, third));
  });

  it("keeps nobody else from a board that they both want", async () => {
    const app = await server.start(3);
    const [eve = "", ada = ""] = await people("Eve", "Ada");
    for (let k = 0; k < 2; k += 1) await server.own(eve);
    const id = await boardOf(ada, { [eve]: "Read" });
    const eves = await app.connect(user(eve));
    const isOver = new AbortController();
    const asks = async (): Promise<void> => {
      while (!isOver.signal.aborted) await enter(eves, id);
    };
    const all = Array.from({ length: 4 }, asks);
    await pause(50);
    const adas = await server.comes(id, ada);
    expect([adas.page.isWaiting, isOpen(id)]).toEqual([false, true]);
    isOver.abort();
    await Promise.allSettled(all);
  });

  it("makes no work for those who draw, not even twenty of them", async () => {
    await server.start(3);
    const [ada = "", ben = "", cleo = "", ...twenty] = await people(
      ...["Ada", "Ben", "Cleo"],
      ...Array.from({ length: 20 }, (_, k) => `Person ${String(k)}`),
    );
    const id = await boardOf(ada, { [ben]: "Moderate" });
    const adas = await server.comes(id, ada);
    const bens = await server.comes(id, ben);
    for (const one of [ben, cleo]) await server.own(one);
    adas.page.draw([HOME]);
    await agreed(adas, bens);
    const board = boards().at(id);
    const theirs = await Promise.all(
      twenty.map(async (one) => server.open(await boardOf(one), one)),
    );
    await Promise.all(theirs.map(waits));
    const stores = vi.spyOn(testDb.board, "updateMany");
    for (let k = 0; k < 40; k += 1) {
      adas.page.draw([inHome(`Box ${String(k)}`)]);
      await pause(25);
    }
    await agreed(adas, bens);
    expect(theirs.filter(({ page }) => page.isWaiting)).toHaveLength(20);
    // The whole board has come once to each, and it's stored as seldom as without them
    expect([adas, bens].map(({ page }) => [page.comes, page.said])).toEqual([
      [1, []],
      [1, []],
    ]);
    expect(stores.mock.calls.length).toBeLessThan(4);
    expect(boards().at(id)).toBe(board);
  });
});
