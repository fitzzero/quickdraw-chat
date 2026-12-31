// How large one board can get, over real sockets. What counts: whoever hears no hears why, and a board that is
// full stays one on which people draw, take something away and undo.

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import type { Change } from "@fitzzero/quickdraw-ui/bones";
import type { Sent } from "@fitzzero/quickdraw-ui/board";
import { testPrisma } from "@project/db/testing";
import { isNoRoom, isOnlyYours, NO_ROOM, TOO_MUCH_WAITS } from "@project/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Turns } from "../../services/board/turns.js";
import { user } from "../utils/app.js";
import { addThreads } from "../utils/board-threads.js";
import { takeATurn } from "../utils/board-turn.js";
import {
  agreed,
  boardOf,
  HOME,
  inHome,
  isThere,
  type Opened,
  pageOf,
  people,
  SmallServer,
  textOf,
  weightOf,
} from "../utils/small-server.js";

const server = new SmallServer();
afterEach(() => server.end());

/** Ada's own board, on a server that gives a single one as much as two small ones take, or half of another number. */
async function adas(small = 4) {
  const app = await server.start(small);
  const [ada = ""] = await people("Ada");
  const { id, ...one } = await server.own(ada);
  const draws = async (...changes: Change[]): Promise<void> => {
    one.page.draw(changes);
    await isThere(one);
  };
  return { app, ada, id, one, draws };
}
const pagesOf = (one: Opened): number => [...textOf(one).matchAll(/^Page \d+: screen$/gmu)].length;

describe("a board that is nearly full", () => {
  it("takes small strokes and no large ones, and whatever makes it smaller", async () => {
    const { ada, id, one, draws } = await adas();
    const { said } = one.page;
    let k = 0;
    while (said.length === 0) await draws(pageOf(`Page ${String((k += 1))}`, 75));
    expect(said).toEqual([expect.stringMatching(/^That's too much for this board right now/u)]);
    // What was refused is gone from the page as well, and all else is there
    expect(k).toBeGreaterThan(3);
    expect(pagesOf(one)).toBe(k - 1);
    expect(weightOf(id)).toBeLessThan(2);

    for (let j = 0; j < 20; j += 1) await draws(j === 0 ? HOME : inHome(`Small ${String(j)}`));
    await draws({ do: "remove", box: "Page 1" });
    expect(pagesOf(one)).toBe(k - 2);
    one.page.undo();
    await isThere(one);
    expect(pagesOf(one)).toBe(k - 1);
    expect(said).toHaveLength(1);
    // and whoever comes now has the same
    await agreed(one, await server.comes(id, ada));
  });

  it("never gets any larger than that, however long somebody draws on it", async () => {
    const { id, one, draws } = await adas();
    await draws(HOME);
    let most = 0;
    for (let k = 0; k < 30; k += 1) {
      await draws(pageOf("Try", 75));
      if (!textOf(one).includes("Try")) break;
      await draws({ do: "remove", box: "Try" });
      most = Math.max(most, weightOf(id));
    }
    // What is taken away can come back, so the board keeps it for a while, and has less room for more
    expect(one.page.said).toEqual([expect.stringMatching(/too much for this board/u)]);
    expect(most).toBeGreaterThan(1.2);
    expect(most).toBeLessThan(2);
    one.page.undo();
    await isThere(one);
    expect(textOf(one)).toContain("Try: screen");
    await draws(inHome("Small"));
    expect(textOf(one)).toContain("Small");
  });
});

describe("a board whose threads take all that it can have", () => {
  it("has no room for more words, and says what helps", async () => {
    const app = await server.start(2);
    const [ada = ""] = await people("Ada");
    const id = await boardOf(ada);
    await addThreads(id, ada, 60);
    await server.comes(id, ada);
    const { call } = await app.connect(user(ada));
    const word = { id: "w", thread: "t", says: "Is that all?" };
    const no = await call.boardService.say({ id, word }).catch((error: unknown) => error);
    expect(String(no)).toMatch(/no room for more words.*Say first which threads are done/u);
    // It doesn't help to close another board, so nobody should wait
    expect(isNoRoom(no)).toBe(false);
    expect(await testPrisma.boardWord.count({ where: { id: "w" } })).toBe(0);
  });
});

describe("a stroke that takes another one back", () => {
  it("can only be as large as any other when this board doesn't know that one", async () => {
    const { app, ada, id, draws } = await adas();
    await draws(HOME);
    const { call } = await app.connect(user(ada));
    await call.boardService.enter({ id, page: "p" });
    let k = 0;
    const stroke = (sent: Partial<Sent>) => {
      k += 1;
      const all: Sent = { id: String(k), page: "p", at: 1, changes: [], ...sent };
      return call.boardService.stroke({ id, sent: all });
    };
    const many = Array.from({ length: 501 }, (_, j) => inHome(`Box ${String(j)}`));
    const long = [{ id: "n", says: "a".repeat(10_000) }];
    const notes = Array.from({ length: 11 }, (_, j) => ({ ...long[0], id: `n${String(j)}` }));
    const isWrong = { code: "VALIDATION" };
    await expect(stroke({ changes: many })).rejects.toMatchObject(isWrong);
    for (const undoes of ["nothing", "p"]) {
      await expect(stroke({ undoes, changes: many })).rejects.toMatchObject(isWrong);
      await expect(stroke({ undoes, beside: { notes } })).rejects.toMatchObject(isWrong);
    }
    // A small one is drawn, since the other one may only have been forgotten
    expect(await stroke({ undoes: "nothing", changes: [inHome("Back")] })).toMatchObject({ n: 2 });
  });
});

describe("a stroke that was refused", () => {
  it("hears that again when it comes a second time, and the board remembers little of it", async () => {
    const { app, ada, id, draws } = await adas();
    await draws(HOME);
    const { call } = await app.connect(user(ada));
    await call.boardService.enter({ id, page: "p" });
    const names = Array.from({ length: 200 }, (_, k) => `Box ${String(k)}`);
    const changes = names.map((name): Change => ({ do: "remove", box: `Home.${name}` }));
    const sent: Sent = { id: "s", page: "p", at: 1, changes };
    const first = await call.boardService.stroke({ id, sent });
    expect(first.n).toBeUndefined();
    expect(first.wrong).toHaveLength(names.length);
    // Now it could be done, but its page has thrown it away
    await draws(...names.map(inHome));
    const again = await call.boardService.stroke({ id, sent });
    expect(again.n).toBeUndefined();
    expect(again.wrong.length).toBeGreaterThan(5);
    expect(again.wrong).toEqual(first.wrong.slice(0, again.wrong.length));
    expect(again.wrong.join("").length).toBeLessThanOrEqual(1_000);
  });
});

describe("strokes that wait for their turn", () => {
  it("are only so many letters of one person's, and a page keeps what is over that", async () => {
    const { app, ada, id, draws } = await adas(200);
    const names = Array.from({ length: 9 }, (_, k) => `Long ${String(k)}`);
    await draws(HOME, ...names.map(inHome));
    const { call } = await app.connect(user(ada));
    await call.boardService.enter({ id, page: "p" });
    const stroke = async (k: number): Promise<string> => {
      const facts = { kind: "text", words: k.toString(36).repeat(10_000) } as const;
      const changes = names.map((name): Change => ({ do: "set", box: `Home.${name}`, facts }));
      const sent: Sent = { id: String(k), page: "p", at: 1, changes };
      const answer = await call.boardService
        .stroke({ id, sent })
        .catch((error: unknown) => (isNoRoom(error) ? String(error) : "Something else"));
      if (typeof answer === "string") return answer;
      return answer.n === undefined ? answer.wrong.join(" ") : "drawn";
    };
    await takeATurn(user(ada));
    const answers = await Promise.all(Array.from({ length: 13 }, (_, k) => stroke(k)));
    expect(answers.filter((one) => one === "drawn")).toHaveLength(11);
    const over = answers.filter((one) => /Too much of yours waits already/u.test(one));
    expect(over).toHaveLength(2);
    // Nothing waits any more, so it goes through now
    expect(await stroke(20)).toBe("drawn");
  });

  it("make the same person's page wait, which doesn't say that the server has no room", async () => {
    const { app, ada, id, one, draws } = await adas(200);
    const names = Array.from({ length: 9 }, (_, k) => `Long ${String(k)}`);
    await draws(HOME, ...[...names, "Mine"].map(inHome));
    const { call } = await app.connect(user(ada));
    await call.boardService.enter({ id, page: "p" });
    const long = (words: string, boxes = names): Change[] =>
      boxes.map((name) => ({
        do: "set",
        box: `Home.${name}`,
        facts: { kind: "text", words: words.repeat(10_000) },
      }));
    await takeATurn(user(ada));
    const keep = vi.spyOn(Turns.prototype, "keep");
    // As many as can wait, from another page of theirs
    const others = Array.from({ length: 11 }, (_, k) =>
      call.boardService.stroke({
        id,
        sent: { id: String(k), page: "p", at: 1, changes: long(k.toString(36)) },
      }),
    );
    await vi.waitFor(() => {
      expect(keep).toHaveBeenCalledTimes(others.length);
    });
    // In a box of its own, since they aren't drawn in the order in which they came
    one.page.draw(long("z", ["Mine"]));
    const answers = await Promise.all(others);
    expect(answers.every(({ n }) => n !== undefined)).toBe(true);
    await isThere(one);
    const ends = await Promise.allSettled(keep.mock.results.map(({ value }) => value as unknown));
    const refused = ends.flatMap((end) =>
      end.status === "rejected" ? [end.reason as unknown] : [],
    );
    expect(refused.length).toBeGreaterThan(0);
    expect(refused.every((error) => isNoRoom(error) && isOnlyYours(error))).toBe(true);
    expect(textOf(one)).toContain("zzz");
    expect([one.page.waits, one.page.said]).toEqual([[], []]);
  });

  it("leave it said that the server has no room, until something goes through", async () => {
    const { one, draws } = await adas();
    const keep = vi.spyOn(Turns.prototype, "keep");
    const seen: boolean[] = [];
    for (const data of [TOO_MUCH_WAITS, NO_ROOM, TOO_MUCH_WAITS, TOO_MUCH_WAITS]) {
      keep.mockImplementationOnce(() => {
        seen.push(one.page.isWaiting);
        return Promise.reject(new QuickdrawError("CONFLICT", "Not now", data));
      });
    }
    await draws(HOME);
    expect(seen).toEqual([false, false, true, true]);
    expect(one.page.waits).toEqual([true, false]);
    expect(textOf(one)).toContain("Home: screen");
  });
});
