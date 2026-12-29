// An agent that waits for its turn, on a clock that the test moves: no page, no
// socket and no key, only the open board, what is done there, and the time.

import type { Change } from "@fitzzero/quickdraw-ui/bones";
import type { Hand, Note, Who } from "@fitzzero/quickdraw-ui/board";
import { testPrisma } from "@project/db/testing";
import { AGENT } from "@project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OpenBoard } from "../../services/board/open-board.js";
import { boards } from "../../services/board/rooms.js";
import { createTestUser } from "../factories/user-factory.js";
import { startTestApp, user, type ApiTestApp } from "../utils/app.js";
import { beforeWaiting } from "../utils/board-agent.js";
import { otherServer } from "../utils/other-server.js";

const SECOND = 1_000;
const HOME: Change = { do: "add", box: { name: "Home", kind: "screen", wide: 390, high: 844 } };
const inHome = (name: string): Change => ({ do: "add", into: "Home", box: { name } });

let app: ApiTestApp;
let boardId: string;
let board: OpenBoard;

beforeEach(async () => {
  app = await startTestApp();
  const { id: ownerId } = await createTestUser();
  const { id } = await testPrisma.board.create({ data: { title: "Shop", ownerId, acl: [] } });
  boardId = id;
  board = await boards().load(id, { principal: user(ownerId) }, () => Promise.resolve());
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
});
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const passes = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);

/** A person at the board. */
function person(name: string) {
  const page = `${name}'s`;
  const who: Who = { id: name, name };
  board.enter(page, { socketId: page, who, canDraw: true });
  let k = 0;
  return {
    /** Draws a stroke, or takes one back, and says how it's called. */
    draws: (changes: Change[], notes?: Note[], undoes?: string): string => {
      k += 1;
      const { n: at } = board.start();
      const id = `${name} ${String(k)}`;
      const sent = {
        ...{ id, page, at, changes },
        ...(notes && { beside: { notes } }),
        ...(undoes !== undefined && { undoes }),
      };
      expect(board.draw(page, sent).wrong).toEqual([]);
      return id;
    },
    hand: (hand: Hand): void => {
      board.hand(page, page, hand);
    },
    /** Moves a page to another place on the board. */
    moves: (home: string, place: readonly [number, number]): void => {
      board.draw(page, {
        id: `${page} moves`,
        page,
        at: board.start().n,
        changes: [],
        beside: { places: { [home]: place } },
      });
    },
    goes: (): Promise<void> => board.leave(page, true),
  };
}

/** An agent of Ada's. It remembers what it has seen and heard, as the MCP server does for it. */
function agent(name = "a") {
  const visitor = {
    name: `${AGENT}Ada:${name}`,
    who: { id: "Ada", name: "Ada's agent", isAgent: true as const },
    person: "Ada",
    canDraw: true,
  };
  let seen: string | undefined;
  let heard: string | undefined;
  const ends = new AbortController();
  /** Waits, and says what it was told, or undefined while it waits. */
  const waits = () => {
    const wait: { says?: string } = {};
    void board.agents
      .wait(visitor, {
        title: "Shop",
        at: heard,
        signal: ends.signal,
        askAgain: () => Promise.resolve(),
      })
      .then(({ at, says }) => {
        if (at !== undefined) seen = heard = at;
        wait.says = says;
      });
    return wait;
  };
  const does = ({ at, says }: { at: string; says: string }): string => {
    seen = at;
    return beforeWaiting(says);
  };
  return {
    visitor,
    ends,
    waits,
    /** The same, for an answer that has to come at once. */
    asks: async (): Promise<string | undefined> => {
      const wait = waits();
      await passes(0);
      return wait.says;
    },
    changes: (lines: string): string => does(board.agents.change(visitor, lines, seen)),
  };
}

/** Ada at a board with a page on it, and an agent that has looked at it. */
async function together(...changes: Change[]) {
  const ada = person("Ada");
  ada.draws([HOME, ...changes]);
  const claude = agent();
  await claude.asks();
  await passes(10 * SECOND);
  return { ada, claude };
}

describe("an agent's turn", () => {
  it("comes when somebody has drawn, and has rested for 2.5 seconds", async () => {
    const ada = person("Ada");
    const claude = agent();
    // whoever comes hears at once what is there
    expect(await claude.asks()).toBe(
      'It\'s your turn.\nThe board "Shop"\nHere: your person @"Ada"\n\n(It\'s empty.)',
    );
    const wait = claude.waits();
    await passes(10 * SECOND);
    ada.draws([HOME]);
    await passes(2 * SECOND);
    ada.draws([inHome("Menu")]);
    await passes(2.4 * SECOND);
    expect(wait.says).toBeUndefined();
    await passes(0.1 * SECOND);
    expect(wait.says).toBe(
      [
        "It's your turn.",
        'your person @"Ada": new Home: screen, 390 x 844',
        'your person @"Ada": new Menu, in Home',
        "",
        'Here: your person @"Ada"',
        "",
        "As it is now:",
        "Home: screen, 390 x 844",
        "  Menu",
      ].join("\n"),
    );
  });

  it.each<Hand>([
    { does: "draws", draft: [10, 10, 80, 40] },
    { does: "carries", box: "Home.Menu" },
    { does: "types", box: "Home.Menu", words: "Pla" },
  ])("doesn't come while a hand $does, also when it holds still", async (hand) => {
    const { ada, claude } = await together(inHome("Menu"));
    const wait = claude.waits();
    ada.draws([inHome("Foot")]);
    await passes(SECOND);
    ada.hand(hand);
    // a page says the same again and again, to keep what it holds
    for (let k = 0; k < 10; k++) {
      await passes(1.5 * SECOND);
      ada.hand(hand);
    }
    expect(wait.says).toBeUndefined();
    ada.hand({ does: "looks", at: [90, 50] });
    await passes(2.4 * SECOND);
    expect(wait.says).toBeUndefined();
    await passes(0.1 * SECOND);
    expect(wait.says).toContain('your person @"Ada": new Foot, in Home');
  });

  it("comes although a hand was left in a box, or a page went with one", async () => {
    const { ada, claude } = await together(inHome("Menu"));
    let wait = claude.waits();
    ada.draws([inHome("Foot")]);
    // her page keeps the box for her, but she types nothing more
    for (let k = 0; k < 20; k++) {
      ada.hand({ does: "types", box: "Home.Menu", words: "Pla" });
      expect(wait.says).toBeUndefined();
      await passes(1.5 * SECOND);
    }
    expect(wait.says).toContain('your person @"Ada": new Foot, in Home');

    const ben = person("Ben");
    wait = claude.waits();
    ben.draws([inHome("Side")]);
    ben.hand({ does: "draws" });
    await passes(5 * SECOND);
    expect(wait.says).toBeUndefined();
    await ben.goes();
    await passes(2.5 * SECOND);
    expect(wait.says).toContain('@"Ben": new Side, in Home');
  });

  it("isn't put off by somebody who only looks around, nor by another agent", async () => {
    const { ada, claude } = await together();
    const wait = claude.waits();
    ada.draws([inHome("Menu")]);
    for (let k = 1; k <= 5; k++) {
      await passes(0.5 * SECOND);
      ada.hand({ does: "looks", at: [k, k] });
      agent("b").changes(`add Home.Box ${String(k)}`);
    }
    expect(wait.says).toContain('your person @"Ada": new Menu, in Home');
  });

  it("doesn't come when only another agent has drawn, or something was moved on the board", async () => {
    const { ada, claude } = await together();
    const heading = { id: "h", says: "1 Start" };
    ada.draws([], [{ ...heading, at: [0, -50] }]);
    await passes(3 * SECOND);
    expect(await claude.asks()).toContain('your person @"Ada": says: "1 Start"');
    const wait = claude.waits();
    agent("b").changes("add Home.Menu");
    ada.moves("Home", [500, 40]);
    ada.draws([], [{ ...heading, at: [500, -10] }]);
    await passes(49.9 * SECOND);
    expect(wait.says).toBeUndefined();
    await passes(0.1 * SECOND);
    // it's told all the same, but two agents would never stop to answer each other
    expect(wait.says).toMatch(
      /^Nobody has drawn yet\. .+\nSince you looked last:\n {2}@"Ada's agent": /u,
    );
    expect(await claude.asks()).toBeUndefined();
  });
});

describe("what an agent hears", () => {
  it("is everything once, also what came while it was busy", async () => {
    const { ada, claude } = await together(inHome("Box"));
    ada.draws([inHome("Menu")]);
    // it hears that at the end of another answer. It needs it for its next lines, but may pass over it
    expect(claude.changes("add Home.Foot")).toBe(
      'Done:\n  new Foot, in Home, after Box\nSince you looked last:\n  your person @"Ada": new Menu, in Home',
    );
    ada.draws([{ do: "rename", box: "Home.Box", name: "Plant" }]);
    await passes(3 * SECOND);
    const says = await claude.asks();
    expect(says).toMatch(
      /^It's your turn\.\nyour person @"Ada": new Menu, in Home\nyour person @"Ada": Box is now called Plant\n\n/u,
    );
    // nothing is left, so it waits, and then hears only what is new
    const wait = claude.waits();
    await passes(10 * SECOND);
    expect(wait.says).toBeUndefined();
    ada.draws([{ do: "add", box: { name: "Shop", kind: "screen" } }]);
    await passes(2.5 * SECOND);
    expect(wait.says).toBe(
      'It\'s your turn.\nyour person @"Ada": new Shop: screen\n\nHere: your person @"Ada"\n\nAs it is now:\nShop: screen',
    );
  });

  it("is nothing yet after 50 seconds, and after three times that it can stop", async () => {
    const { ada, claude } = await together();
    const nothing = async (): Promise<string | undefined> => {
      const wait = claude.waits();
      await passes(49.9 * SECOND);
      expect(wait.says).toBeUndefined();
      await passes(0.1 * SECOND);
      return wait.says;
    };
    expect(await nothing()).toBe(
      'Nobody has drawn yet. They may still be thinking, so wait again.\nHere: your person @"Ada"',
    );
    expect(await nothing()).toContain("wait again");
    expect(await nothing()).toContain("you can stop");
    // as soon as something happens it counts anew
    ada.draws([inHome("Menu")]);
    await passes(3 * SECOND);
    expect(await claude.asks()).toContain("Menu");
    expect(await nothing()).toContain("wait again");
    expect(await nothing()).toContain("wait again");
    claude.changes("add Home.Foot");
    await ada.goes();
    expect(await nothing()).toMatch(/wait again\.\nNobody else is here\.$/u);
  });

  it("is only that somebody is still at it, when they never rest", async () => {
    const { ada, claude } = await together();
    for (const names of [Array.from({ length: 30 }, (_, k) => `Box ${String(k)}`), ["Last"]]) {
      const wait = claude.waits();
      for (const name of names) {
        ada.draws([inHome(name)]);
        await passes(2 * SECOND);
      }
      if (names.length > 1) {
        expect(wait.says).toBe('Still drawing: your person @"Ada". Wait again to hear all of it.');
        continue;
      }
      await passes(SECOND);
      expect(wait.says?.match(/^your person @"Ada": new /gmu)).toHaveLength(31);
    }
    // nor does the first box of somebody count as nothing
    const wait = claude.waits();
    await passes(45 * SECOND);
    ada.hand({ does: "draws" });
    await passes(5 * SECOND);
    expect(wait.says).toContain('Still drawing: your person @"Ada"');
  });

  it("is the whole board, when nobody knows any more what has happened since", async () => {
    const { ada, claude } = await together();
    for (let k = 1; k <= 401; k++) ada.draws([inHome(`Box ${String(k)}`)]);
    await passes(3 * SECOND);
    const says = await claude.asks();
    expect(says).not.toContain("Since you looked last");
    expect(says).toContain("\n  Box 401");
    expect(await claude.asks()).toBeUndefined();
  });

  it("is told in short when somebody does a lot in one go", async () => {
    const { ada, claude } = await together();
    ada.draws(Array.from({ length: 100 }, (_, k) => inHome(`Box ${String(k)}`)));
    await passes(3 * SECOND);
    const [, first, ...others] = ((await claude.asks()) ?? "").split("\n");
    expect(first).toMatch(/new Box 19, in Home; and 80 more changes$/u);
    expect(others.join("\n")).toContain("\n  Box 99");
  });
});

describe("a wait", () => {
  it("costs nothing", async () => {
    // the driver of a real database has timers of its own, whenever it's done
    vi.spyOn(board, "store").mockResolvedValue();
    const { ada, claude } = await together();
    await passes(10 * SECOND);
    const before = vi.getTimerCount();
    const wait = claude.waits();
    // one timer for the end, and none that shows the agent for a while
    expect(vi.getTimerCount()).toBe(before);
    ada.hand({ does: "draws" });
    await passes(20 * SECOND);
    expect(vi.getTimerCount()).toBe(before);
    ada.draws([inHome("Menu")]);
    await passes(2.5 * SECOND);
    expect(wait.says).toContain("Menu");
    expect(vi.getTimerCount()).toBe(before);
  });

  it("is seen by the others, also when the agent draws in the same moment", async () => {
    const { ada, claude } = await together();
    const wait = claude.waits();
    const does = () => board.hands().find(({ by }) => by.isAgent)?.does;
    claude.changes("add Home.Foot");
    expect(does()).toBe("waits");
    ada.draws([inHome("Menu")]);
    await passes(2.5 * SECOND);
    expect(wait.says).toMatch(/^It's your turn\.\nyour person @"Ada": new Menu, .+\n\n/u);
    expect(does()).toBe("thinks");
  });

  it("is over at once when the agent goes, and nobody sees it any more", async () => {
    const { claude } = await together();
    claude.waits();
    expect(board.hands().map(({ by, does }) => [by.name, does])).toEqual([
      ["Ada", "looks"],
      ["Ada's agent", "waits"],
    ]);
    claude.ends.abort();
    await passes(0);
    expect(board.hands().map(({ by }) => by.name)).toEqual(["Ada"]);
  });

  it("is over at once when the server stops", async () => {
    const { ada, claude } = await together();
    ada.draws([inHome("Menu")]);
    const wait = claude.waits();
    await boards().close();
    expect(wait.says).toBe("The server stops. It may be back in a moment, so wait again then.");
  });

  it("is over at once when a newer server has written the board", async () => {
    const { claude } = await together();
    // The clock here says nothing about how long the database takes
    await board.store();
    const newer = await otherServer(boardId, { isNewer: true });
    await newer.draw(inHome("Theirs"));
    const wait = claude.waits();
    await board.look();
    await passes(0);
    expect(wait.says).toBe(
      "A newer version of the app is just starting, and this board waits for it. Call again in a minute.",
    );
    // Its next call goes to that one, so nobody waits for it here
    expect(board.hands().map(({ by }) => by.name)).toEqual(["Ada"]);
  });

  it("is over when the same agent waits in another call, or five others have come", async () => {
    const { claude } = await together();
    const [first, second] = [claude.waits(), claude.waits()];
    await passes(0);
    expect([first.says, second.says]).toEqual(["You wait in another call by now.", undefined]);
    for (let k = 1; k <= 5; k++) agent(String(k)).waits();
    await passes(0);
    expect(second.says).toContain("You can stop");
    expect(board.hands()).toHaveLength(6);
  });
});
