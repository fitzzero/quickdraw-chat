// What people and agents say to each other at a board, in threads beside the drawing.
// People are at pages without a picture, over real sockets, and agents call the
// service. Nobody here rests for less than a minute, so an agent that answers a word
// has heard it at once.

import type { StreamSubscribeReply } from "@fitzzero/quickdraw-core";
import { emitWithAck, expectBudget } from "@fitzzero/quickdraw-core/testing";
import { type Change, writeText } from "@fitzzero/quickdraw-ui/bones";
import type { Thread, Word } from "@fitzzero/quickdraw-ui/board";
import { testPrisma } from "@project/db/testing";
import { AGENT } from "@project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boards } from "../../services/board/rooms.js";
import { createTestUser } from "../factories/user-factory.js";
import { agent, startTestApp, user, type ApiTestApp, type StartOptions } from "../utils/app.js";
import { beforeWaiting, WAIT_AGAIN } from "../utils/board-agent.js";
import { BoardPage } from "../utils/board-page.js";
import { Line } from "../utils/line.js";
import { withoutTable } from "../utils/table-away.js";

const SECOND = 1_000;
const QUIET = { quiet: 60 * SECOND };
const HOARD: Change = {
  do: "add",
  box: {
    name: "Hoard",
    kind: "screen",
    ...{ wide: 390, high: 844 },
    inside: [{ name: "Dragon", kind: "picture" }, { name: "Gold" }],
  },
};
const MAGIC: Change = {
  do: "add",
  box: { name: "Magic", kind: "screen", wide: 390, high: 844, inside: [{ name: "Book" }] },
};

let app: ApiTestApp;
const closing: (() => void)[] = [];

async function start(boardTimes: StartOptions["boards"] = {}): Promise<void> {
  app = await startTestApp({ boards: { ...QUIET, ...boardTimes } });
}
beforeEach(() => start());
afterEach(async () => {
  for (const close of closing.splice(0)) close();
  await app.close();
  vi.restoreAllMocks();
});

/** A page at a board, and what it shows of the threads there. */
async function pageAt(id: string, userId: string, name: string) {
  const line = await Line.open(app.url);
  const page = new BoardPage(line.url, id, name, { principal: user(userId) });
  closing.push(() => {
    page.close();
    line.close();
  });
  const { talk } = page.wire;
  let list: readonly Thread[] = [];
  talk.threads((threads) => {
    list = threads;
  });
  await vi.waitFor(() => {
    expect(page.isDone).toBe(true);
  }, 5_000);
  let k = 0;
  return {
    ...{ page, line, talk },
    list: () => list,
    /** The thread with this title, once the page has it as somebody expects it. */
    sees: (title: string, ...what: object[]) =>
      vi.waitFor(() => {
        const one = list.find((thread) => thread.title === title);
        for (const some of what) expect(one).toMatchObject(some);
        return one ?? expect.fail(`no thread is called ${title}`);
      }),
    /** Opens a thread. Answers with everything that the page was told there, each time by itself. */
    opens: (thread: string): Word[][] => {
      const heard: Word[][] = [];
      closing.push(talk.words(thread, (words) => heard.push([...words])));
      return heard;
    },
    /** Says something, in a new thread if there is none with this id. */
    says: (thread: string, says: string, ...on: string[]): Promise<void> => {
      k += 1;
      return talk.say({ id: `${name} ${String(k)}`, thread, says, on });
    },
    /** Draws, and waits until the server has it and this page too. */
    draws: async (...changes: Change[]): Promise<void> => {
      page.draw(changes);
      await vi.waitFor(() => {
        expect(page.isDone).toBe(true);
        expect(page.copy.n).toBe(boards().at(id)?.start().n);
      });
    },
    undoes: async (): Promise<void> => {
      page.undo();
      await vi.waitFor(() => {
        expect(page.isDone).toBe(true);
      });
    },
  };
}

/** One session of an agent. It remembers what it was told, as the MCP server does for it. */
function agentAt(id: string, userId: string, name = "a") {
  const { boardService } = app.as(agent(userId));
  let at: string | undefined;
  const visit = () => ({ id, agent: name, ...(at !== undefined && { at }) });
  const hears = async (answer: Promise<{ at?: string; says: string }>): Promise<string> => {
    const told = await answer;
    at = told.at ?? at;
    return beforeWaiting(told.says);
  };
  return {
    reads: () => hears(boardService.read(visit())),
    /** Forgets what it was told since then, as when an answer gets lost. */
    forgets: (known: string | undefined): void => {
      at = known;
    },
    knows: () => at,
    draws: (...lines: string[]) =>
      hears(boardService.change({ ...visit(), lines: lines.join("\n") })),
    undoes: () => hears(boardService.undo(visit())),
    says: (says: string, title?: string) =>
      hears(boardService.speak({ ...visit(), says, ...(title !== undefined && { in: title }) })),
    asks: (question: string, more: { box?: string; in?: string } = {}) =>
      hears(boardService.ask({ ...visit(), question, ...more })),
    answers: (answer: string) => hears(boardService.answer({ ...visit(), answer })),
    /** Waits. `says` is what it was told, once it was. */
    waits: () => {
      const wait: { says?: string; answer: Promise<string> } = {
        answer: hears(boardService.wait(visit())),
      };
      void wait.answer.then((says) => {
        wait.says = says;
      });
      return wait;
    },
  };
}

/** Ada's board with two pages on it. Ben may draw there and Cleo may look. Dan has nothing to do with it. */
async function hoard() {
  const [ada, ben, cleo, dan] = [
    await createTestUser({ name: "Ada" }),
    await createTestUser({ name: "Ben" }),
    await createTestUser({ name: "Cleo" }),
    await createTestUser({ name: "Dan" }),
  ];
  const acl = [
    { userId: ben.id, level: "Moderate" },
    { userId: cleo.id, level: "Read" },
  ];
  const { id } = await testPrisma.board.create({ data: { title: "Hoard", ownerId: ada.id, acl } });
  const bens = await pageAt(id, ben.id, "ben's");
  await bens.draws(HOARD, MAGIC);
  return {
    ...{ id, ada: ada.id, ben: ben.id, cleo: cleo.id, dan: dan.id, bens },
    /** An agent that has looked at the board. */
    agentOf: async (userId: string, name?: string) => {
      const one = agentAt(id, userId, name);
      await one.reads();
      return one;
    },
  };
}
const claudeAt = async () => {
  const board = await hoard();
  return { ...board, claude: await board.agentOf(board.ada) };
};
/** The same agent, for a call past the service. */
const visitorOf = (userId: string) => ({
  name: `${AGENT}${userId}:a`,
  who: { id: userId, name: "Ada's agent", isAgent: true as const },
  ...{ person: "Ada", canDraw: true },
});
const nextTick = (ms = 10): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
/**
 * From now on, the time only passes when the test says so. Then no word gets late because a machine
 * is slow. The board still looks again by itself whether one has got late.
 */
function holdTime(): (ms: number) => void {
  let now = Date.now();
  vi.spyOn(Date, "now").mockImplementation(() => now);
  return (ms) => {
    now += ms;
  };
}
const BIGGER = '@"Ben" tells you in "make this bigger", 1 = Hoard.Dragon: "make this bigger"';

/** Holds up every word that is to be stored, until somebody lets go. */
async function holdWords(): Promise<() => Promise<void>> {
  let [letGo, isHeld] = [(): void => undefined, (): void => undefined];
  const gone = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  const held = new Promise<void>((resolve) => {
    isHeld = resolve;
  });
  const over = testPrisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe('LOCK TABLE "board_words" IN ACCESS EXCLUSIVE MODE');
    isHeld();
    await gone;
  });
  await held;
  return async () => {
    letGo();
    await over;
  };
}

/** Whether anybody at the board waits. */
const isWaiting = (id: string, name: string): boolean =>
  boards()
    .at(id)
    ?.agents.here()
    .some(({ page, isWaiting: is }) => is && page.endsWith(`:${name}`)) === true;
const waitsAt = (id: string, name = "a"): Promise<void> =>
  vi.waitFor(() => {
    expect(isWaiting(id, name)).toBe(true);
  });

describe("what a person says", () => {
  it("reaches the agent that waits at once, with the boxes that it's about", async () => {
    const { id, bens, claude } = await claudeAt();
    const wait = claude.waits();
    await waitsAt(id);
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    expect(await wait.answer).toBe(
      [
        BIGGER,
        "It's your turn.",
        "",
        'Here: @"Ben"',
        "",
        "As it is now:",
        "Hoard: screen, 390 x 844\n  Dragon: picture\n  Gold",
      ].join("\n"),
    );
    // the others see whose matter it is
    await bens.sees("make this bigger", {
      with: { name: "Ada's agent", isAgent: true },
      by: { name: "Ben" },
      ...{ pins: [{ n: 1, on: "Hoard.Dragon" }], count: 1 },
      last: { says: "make this bigger", pins: [1] },
    });
    // and it stands nowhere in the drawing
    expect(boards().at(id)?.start().beside).toMatchObject({ notes: [] });
  });

  it("stands in front of the next answer while the agent draws, and only there", async () => {
    const { bens, claude } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    expect(await claude.draws("set Dragon: 300 high")).toBe(`${BIGGER}\nDone:\n  Dragon: 300 high`);
    await bens.says("t", "and red");
    expect(await claude.draws("add Magic.Wand")).toMatch(
      /^@"Ben" tells you in "make this bigger", 1 = Hoard\.Dragon: "and red"\nDone:/u,
    );
    expect(await claude.draws("add Magic.Hat")).toMatch(/^Done:/u);
  });

  it("is told once more when the answer got lost with it", async () => {
    const { bens, claude } = await claudeAt();
    const before = claude.knows();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    expect(await claude.reads()).toContain(BIGGER);
    claude.forgets(before);
    expect(await claude.reads()).toContain(BIGGER);
    expect(await claude.reads()).not.toContain("tells you");
  });

  it("means a box by its number, too", async () => {
    const { bens, claude } = await claudeAt();
    await bens.says("t", "look at these", "Hoard.Dragon", "Magic.Book", "Hoard.Dragon");
    await bens.says("t", "[2] is too small", "Hoard.Gold");
    expect(await claude.reads()).toMatch(
      /^@"Ben" tells you in "look at these", 1 = Hoard\.Dragon, 2 = Magic\.Book: "look at these"\n@"Ben" tells you in "look at these", 2 = Magic\.Book, 3 = Hoard\.Gold: "\[2\] is too small"\n/u,
    );
  });

  it("begins a thread with its first words as a title, until somebody gives it another one", async () => {
    const { bens, claude } = await claudeAt();
    const long = "The dragon has to sit on all of its gold, and nobody ever sees the gold below it";
    await bens.says("t", `${long}\nor so`);
    const title = "The dragon has to sit on all of its gold, and nobody ever…";
    await bens.sees(title, { last: { says: `${long}\nor so` } });
    await bens.talk.change("t", { title: "The gold" });
    await bens.sees("The gold", { count: 1 });
    // in quotes and on one line, so nobody can pretend to be the server
    expect(await claude.reads()).toContain(
      `@"Ben" tells you in "The gold": "${long}\\nor so"\nThe board "Hoard"\n`,
    );
    // not in the middle of a sign, and only the first line
    await bens.says("u", "🐉".repeat(61));
    await bens.sees(`${"🐉".repeat(60)}…`, { count: 1 });
    await bens.says("v", "One\nTwo");
    await bens.sees("One", { count: 1 });
  });

  it("is said once, also when it arrives twice", async () => {
    const { id, ada, bens } = await hoard();
    const word = { id: "w", thread: "t", says: "Hello" };
    await bens.talk.say(word);
    await bens.talk.say(word);
    await bens.sees("Hello", { count: 1 });
    expect(await testPrisma.boardWord.count()).toBe(1);
    // also so late that the server has only the words after it in its memory
    for (let k = 1; k <= 20; k++) await bens.says("t", String(k));
    await bens.talk.say(word);
    await bens.sees("Hello", { count: 21, last: { says: "20" } });
    expect(await testPrisma.boardWord.count()).toBe(21);
    // but a word of somebody else is another one, whatever it's called
    const adas = await pageAt(id, ada, "ada's");
    await expect(adas.talk.say(word)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("goes out once the connection is back, in its order, and is said once", async () => {
    const { bens } = await hoard();
    const { wire } = bens.page;
    const stored = () => testPrisma.boardWord.findMany({ orderBy: { createdAt: "asc" } });
    // the answer to the first one gets lost
    bens.line.isDeaf = true;
    const first = bens.says("t", "make this bigger", "Hoard.Dragon");
    await vi.waitFor(async () => {
      expect(await stored()).toHaveLength(1);
    });
    const isDown = new Promise<void>((resolve) => {
      wire.line(({ isUp }) => {
        if (!isUp) resolve();
      });
    });
    bens.line.cut();
    await isDown;
    const others = ["and red", "or blue"].map((says) => bens.says("t", says));
    expect(wire.hasUnsent).toBe(true);
    await Promise.all([first, ...others]);
    expect(wire.hasUnsent).toBe(false);
    await bens.sees("make this bigger", { count: 3, last: { says: "or blue" }, pins: [{ n: 1 }] });
    const all = (await stored()).map(({ says }) => says);
    expect(all).toEqual(["make this bigger", "and red", "or blue"]);
    // but whatever the server refuses doesn't go again
    await expect(bens.says("v", "Hello", ...Array<string>(200).fill("Hoard"))).rejects.toThrow();
    expect(wire.hasUnsent).toBe(false);
  });

  it("comes after what the same person has said before it, however long that takes", async () => {
    const { id, bens } = await hoard();
    const talk = boards().at(id)?.talk ?? expect.fail("the board isn't open");
    const say = talk.say.bind(talk);
    vi.spyOn(talk, "say").mockImplementationOnce(async (word) => {
      await nextTick(50);
      return say(word);
    });
    await Promise.all(["one", "two"].map((says) => bens.says("t", says)));
    await bens.sees("one", { count: 2, last: { says: "two" } });
  });

  it("is taken until the server has stopped", async () => {
    const { id, ada, bens } = await hoard();
    await boards().close();
    await bens.says("t", "Good night");
    await app.close();
    await start();
    const { talk } = await boards().load(id, { principal: user(ada) }, () => Promise.resolve());
    expect(talk.threads()).toMatchObject([{ title: "Good night" }]);
  });
});

describe("whose matter a thread is", () => {
  it("goes to the agent that has drawn at its boxes last, also when others wait longer", async () => {
    const { id, ada, ben, bens, agentOf } = await hoard();
    const [ink, pencil] = [await agentOf(ada, "ink"), await agentOf(ben, "pencil")];
    await pencil.draws("set Dragon: 300 high");
    await ink.draws("set Book: 300 high");
    // whoever has drawn the page around a box has drawn at it as well
    await bens.draws({ do: "rename", box: "Magic.Book", name: "Spells" });
    const first = ink.waits();
    await waitsAt(id, "ink");
    const second = pencil.waits();
    await waitsAt(id, "pencil");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    expect(await second.answer).toContain(BIGGER);
    expect(first.says).toBeUndefined();
    await bens.sees("make this bigger", { with: { name: "Ben's agent" } });

    await bens.says("u", "these letters", "Magic.Spells");
    expect(await first.answer).toContain('@"Ben" tells you in "these letters", 1 = Magic.Spells:');
    await bens.sees("these letters", { with: { name: "Ada's agent" } });
    // the other one can read that, and who is on it
    expect(await pencil.reads()).toContain(
      'Threads:\n  "these letters", begun by your person @"Ben", @"Ada\'s agent" is on it, 1 = Magic.Spells\n    your person @"Ben": "these letters"\n  "make this bigger", begun by your person @"Ben", yours, 1 = Hoard.Dragon\n    your person @"Ben": "make this bigger"\n',
    );
  });

  it("goes to the one that has waited longest when nobody has drawn there", async () => {
    const { id, ada, ben, bens, agentOf } = await hoard();
    // Since it has done something last. Waiting takes many calls, one after another
    const busy = await agentOf(ada, "busy");
    const [pencil, ink] = [await agentOf(ben, "pencil"), await agentOf(ada, "ink")];
    const second = ink.waits();
    await waitsAt(id, "ink");
    const first = pencil.waits();
    await waitsAt(id, "pencil");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    expect(await first.answer).toContain(BIGGER);
    // the thread stays with it, whoever draws there and whoever waits
    await busy.draws("set Dragon: 300 high");
    await bens.says("t", "and red");
    expect(await busy.reads()).not.toContain("tells you");
    expect(await pencil.reads()).toContain('"and red"');
    expect(second.says).toBeUndefined();
  });

  it("goes to an agent that can draw, if there is one", async () => {
    const { id, ada, cleo, bens, agentOf } = await hoard();
    const [looks, draws] = [await agentOf(cleo, "looks"), await agentOf(ada, "draws")];
    const wait = looks.waits();
    await waitsAt(id, "looks");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    expect(await draws.reads()).toContain(BIGGER);
    expect(wait.says).toBeUndefined();
  });

  it("waits for whoever comes, when no agent is there", async () => {
    const { ada, bens, agentOf } = await hoard();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await bens.says("t", "and red");
    expect((await bens.sees("make this bigger", { count: 2 })).with).toBeUndefined();
    const claude = agentAt((await testPrisma.board.findFirstOrThrow()).id, ada);
    expect(await claude.reads()).toMatch(
      /^@"Ben" tells you in .+: "make this bigger"\n@"Ben" tells you in .+: "and red"\nThe board "Hoard"\n/u,
    );
    await bens.sees("make this bigger", { with: { name: "Ada's agent" } });
    await vi.waitFor(async () => {
      const { agent: page } = await testPrisma.boardThread.findFirstOrThrow();
      expect(page).toBe(visitorOf(ada).name);
    });
    // and only the first one gets it
    const other = await agentOf(ada, "b");
    expect(await other.reads()).not.toContain("tells you");
  });

  it("misses no word when another agent goes while one is stored", async () => {
    const { id, ada, ben, bens, agentOf } = await hoard();
    const { talk, agents } = await boards().load(id, { principal: user(ada) }, () =>
      Promise.resolve(),
    );
    const ink = visitorOf(ada);
    agents.read(ink, "Hoard");
    await bens.says("t", "Hello");
    const { at } = agents.read(ink, "Hoard");
    // the other one has a thread too, and hasn't heard of it yet
    const pencil = await agentOf(ben, "pencil");
    await pencil.draws("set Dragon: 300 high");
    await bens.says("u", "make this bigger", "Hoard.Dragon");

    const letGo = await holdWords();
    const word = talk.say({ thread: "t", by: { id: ben, name: "Ben" }, says: ["and this?"] });
    await nextTick();
    agents.sendAway(ben);
    const first = agents.read(ink, "Hoard", at);
    await letGo();
    await word;
    const next = agents.read(ink, "Hoard", first.at);
    const all = `${first.says}\n${next.says}`.split("\n");
    expect(all.filter((line) => line.startsWith('@"Ben" tells you'))).toEqual([
      BIGGER,
      '@"Ben" tells you in "Hello": "and this?"',
    ]);
  });

  it("goes on to another one with the next word, once its agent has gone", async () => {
    const { id, ada, ben, bens, agentOf } = await hoard();
    const [ink, pencil] = [await agentOf(ada, "ink"), await agentOf(ben, "pencil")];
    await ink.draws("set Dragon: 300 high");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await ink.reads();
    const wait = pencil.waits();
    await waitsAt(id, "pencil");
    boards().sendAway(ada);
    // it has heard that and may have done it, so nobody else does it again
    await bens.says("u", "Is anybody here?");
    expect(await wait.answer).not.toContain("make this bigger");
    await bens.says("t", "and red");
    expect(await pencil.reads()).toMatch(
      /^your person @"Ben" tells you in "make this bigger", 1 = Hoard\.Dragon: "and red"\n {2}Said there before: your person @"Ben": "make this bigger"\nThe board/u,
    );
    await bens.sees("make this bigger", { with: { name: "Ben's agent" } });
  });

  it("goes on at once when its agent goes without having heard it", async () => {
    const { id, ada, ben, bens, agentOf } = await hoard();
    const [ink, pencil] = [await agentOf(ada, "ink"), await agentOf(ben, "pencil")];
    await ink.draws("set Dragon: 300 high");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await bens.sees("make this bigger", { with: { name: "Ada's agent" } });
    // the other one is told all that there is for it by then
    expect(await pencil.draws("add Magic.Hat")).toMatch(/^Done:/u);
    const wait = pencil.waits();
    await waitsAt(id, "pencil");
    boards().sendAway(ada);
    expect(await wait.answer).toContain(BIGGER);
    // when it comes back, it isn't its matter any more
    expect(await ink.reads()).not.toContain("tells you");
  });

  it("goes on to one that waits, when its agent takes too long to hear it", async () => {
    await app.close();
    await start({ hears: 300 });
    const passes = holdTime();
    const { id, ada, ben, bens, agentOf } = await hoard();
    const [ink, pencil] = [await agentOf(ada, "ink"), await agentOf(ben, "pencil")];
    await ink.draws("set Dragon: 300 high");
    const wait = pencil.waits();
    await waitsAt(id, "pencil");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await bens.sees("make this bigger", { with: { name: "Ada's agent" } });
    expect(wait.says).toBeUndefined();
    passes(SECOND);
    expect(await wait.answer).toContain(BIGGER);
    await bens.sees("make this bigger", { with: { name: "Ben's agent" } });
    expect(await ink.reads()).not.toContain("tells you");
    // also when that one only begins to wait after a while
    await bens.says("t", "and red");
    passes(SECOND);
    expect(await ink.waits().answer).toMatch(
      /^@"Ben" tells you in "make this bigger", 1 = Hoard\.Dragon: "and red"\n {2}Said there before: @"Ben": "make this bigger"\nIt's your turn/u,
    );
  });

  it("goes on from one agent to the next, until one of them hears it", async () => {
    await app.close();
    await start({ hears: 300 });
    const passes = holdTime();
    const { id, ada, ben, bens, agentOf } = await hoard();
    const [ink, pencil] = [await agentOf(ada, "ink"), await agentOf(ben, "pencil")];
    await pencil.draws("set Dragon: 250 high");
    await ink.draws("set Dragon: 300 high");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    // this one knows everything that there is for it, and gets the thread only after that
    await pencil.draws("add Magic.Hat");
    const other = await agentOf(ben, "other");
    const wait = other.waits();
    await waitsAt(id, "other");
    boards().sendAway(ada);
    await bens.sees("make this bigger", { with: { name: "Ben's agent" } });
    expect(wait.says).toBeUndefined();
    passes(SECOND);
    expect(await wait.answer).toContain(BIGGER);
    expect(await pencil.reads()).not.toContain("tells you");
  });

  it("stays with an agent that takes longer to draw than one sees it", async () => {
    await app.close();
    await start({ hears: 100 });
    const passes = holdTime();
    const { id, ada, ben, bens, agentOf } = await hoard();
    const ink = await agentOf(ada, "ink");
    await ink.draws("set Dragon: 300 high");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    expect(await ink.reads()).toContain(BIGGER);
    // it was told that, so nobody else is, also while one still sees it
    passes(SECOND);
    const pencil = await agentOf(ben, "pencil");
    const wait = pencil.waits();
    await waitsAt(id, "pencil");
    expect(boards().at(id)?.agents.here()).toHaveLength(2);
    // as when its visit is over
    boards().sendAway(ada);
    expect(boards().at(id)?.agents.here()).toMatchObject([{ isWaiting: true }]);
    expect(await ink.draws("set Dragon: 400 high")).toMatch(/^Done:/u);
    await bens.says("t", "thanks");
    expect(await ink.reads()).toContain('"thanks"');
    expect(wait.says).toBeUndefined();
  });

  it("is none any more once somebody says that it's done, until the next word", async () => {
    const { bens, claude } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await bens.talk.change("t", { isDone: true });
    await bens.sees("make this bigger", { isDone: true });
    const says = await claude.reads();
    expect(says).not.toContain("make this bigger");
    await bens.says("t", "It isn't");
    expect((await bens.sees("make this bigger", { count: 2 })).isDone).toBeUndefined();
    expect(await testPrisma.boardThread.findMany()).toMatchObject([{ isDone: false }]);
    expect(await claude.reads()).toContain('"It isn\'t"');
  });
});

describe("what an agent says", () => {
  it("points at boxes with their addresses, and people read numbers", async () => {
    const { id, bens, claude } = await claudeAt();
    expect(
      await claude.says("[Hoard.Dragon] is too small, and [Book] too. See [Dragon].", "Review"),
    ).toBe(
      'It begins the thread "Review", 1 = Hoard.Dragon, 2 = Magic.Book. Everybody at the board can read it there.',
    );
    const says = "[1] is too small, and [2] too. See [1].";
    await bens.sees("Review", {
      ...{ by: { name: "Ada's agent" }, with: { name: "Ada's agent" }, count: 1 },
      pins: [
        { n: 1, on: "Hoard.Dragon" },
        { n: 2, on: "Magic.Book" },
      ],
      last: { says, pins: [1, 2] },
    });
    // what the server calls it is nobody else's business. In production, nothing else takes that out
    const [thread] = boards().at(id)?.talk.threads() ?? [];
    expect(thread?.last?.says).toBe(says);
    expect(JSON.stringify(thread)).not.toContain(AGENT);
    // the same title is the same thread, and a box has the number that it had
    expect(await claude.says("[Gold] hides behind [2]", "review")).toBe(
      'Everybody at the board can read it in "Review", 3 = Hoard.Gold.',
    );
    await bens.sees("Review", { last: { says: "[3] hides behind [2]", pins: [3] }, count: 2 });
    // an address that isn't there gets what is close to it
    await expect(claude.says("[Hoard.Dragn] is too small", "Review")).rejects.toThrow(
      'no box is called "Hoard.Dragn"',
    );
    await expect(claude.says("[7] is too small", "Review")).rejects.toThrow("no pin 7");
    await bens.sees("Review", { count: 2 });
  });

  it("stands where it was told something last, if it doesn't say where", async () => {
    const { bens, claude } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await bens.says("u", "How do I get here?", "Magic.Book");
    await claude.reads();
    await claude.says("Over the gold");
    await bens.sees("How do I get here?", { count: 2, last: { says: "Over the gold" } });
    await bens.says("t", "well?");
    // of this it knows nothing yet
    await claude.says("Or so");
    await bens.sees("How do I get here?", { count: 3 });
    await claude.says("It is");
    await bens.sees("make this bigger", { count: 3, last: { says: "It is" } });
  });

  it("stands where it was asked, whatever title it gives", async () => {
    const { ada, bens, claude, agentOf } = await claudeAt();
    await bens.says("t", "why is this one so large?", "Hoard.Dragon");
    await claude.reads();
    expect(await claude.says("It's all that one comes for", "Size")).toBe(
      'It answers what you were told in "why is this one so large?", 1 = Hoard.Dragon, so it stands there. Everybody at the board can read it.',
    );
    await bens.sees("why is this one so large?", { count: 2 });
    expect(bens.list()).toHaveLength(1);
    // the next one is about something else
    expect(await claude.says("[Gold] is hard to see", "Review")).toContain(
      'begins the thread "Review"',
    );
    // of two that it was told at once, the one with the last word comes first
    await bens.says("u", "what's this?", "Magic.Book");
    await bens.says("t", "and this?");
    await bens.says("u", "is it red?");
    await claude.reads();
    await claude.says("Yes", "Color");
    await bens.sees("what's this?", { count: 3, last: { says: "Yes" } });
    await claude.says("It's gold", "Gold");
    await bens.sees("why is this one so large?", { count: 4, last: { says: "It's gold" } });
    // and whoever draws has answered with that
    await bens.says("u", "make it green then");
    await claude.reads();
    await claude.draws("set Dragon: 300 high");
    expect(await claude.says("[Book] has no name", "Names")).toContain('begins the thread "Names"');
    // what another agent says there asks for nothing
    await (await agentOf(ada, "other")).says("I know", "Names");
    expect(await claude.reads()).toContain('@"Ada\'s agent" says in "Names"');
    expect(await claude.says("A thought", "Later")).toContain('begins the thread "Later"');
  });

  it("stands where it was asked as long as nothing of what it draws is taken", async () => {
    const { bens, claude } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await claude.reads();
    expect(await claude.undoes()).toContain("Nothing was taken back");
    expect(await claude.draws("set Hoard.Nothing: 300 high")).toContain("Nothing was done");
    expect(await claude.says("Which one?", "Size")).toContain('told in "make this bigger"');
  });

  it("stands in the thread that has nearly this title, if that's its own", async () => {
    const { ada, bens, claude, agentOf } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await claude.draws("set Dragon: 300 high");
    for (const title of ["Ben: Make this bigger", '"make this bigger", 1 = Dragon', "make this"]) {
      expect(await claude.says("It is", title)).toContain('can read it in "make this bigger"');
    }
    await bens.sees("make this bigger", { count: 4 });
    // a short one in a long one is about something else
    expect(await claude.says("There's room", "this")).toContain('begins the thread "this"');
    const long = "make this bigger, and then everything else on this page as well";
    expect(await claude.says("Hm", long)).toContain("begins the thread");
    // and for the thread of another agent it has to be the same
    const other = await agentOf(ada, "other");
    expect(await other.says("Hm", "Make This Bigger")).toContain('read it in "make this bigger"');
    expect(await other.says("Hm", "Ben: make this bigger")).toContain("begins the thread");
  });

  it("stands in the thread about a box, if it gives the address of that one for a title", async () => {
    const { bens, claude } = await claudeAt();
    await bens.says("t", "what if there's no gold?", "Hoard");
    await claude.draws('add Hoard.Hint: text "Nothing here yet"');
    // the box that it was asked about, and what it has drawn in there
    for (const title of ["Hoard.Gold", "Hoard.Hint"]) {
      expect(await claude.says("Like this", title)).toContain(
        'read it in "what if there\'s no gold?"',
      );
    }
    await bens.sees("what if there's no gold?", { count: 3 });
    // another page, an address that nobody has, and one word that is also the name of a box
    for (const title of ["Magic.Book", "Hoard.Nothing", "Gold"]) {
      expect(await claude.says("Hm", title)).toContain(`begins the thread "${title}"`);
    }
  });

  it("stands in a thread whose title is only the beginning of what it writes", async () => {
    const { bens, claude } = await claudeAt();
    const long = "Draw what this list looks like when nobody has a single coin, and while it loads";
    await bens.says("t", long);
    await claude.draws("add Hoard.List");
    const cut = "Draw what this list looks like when nobody has a single…";
    expect(await claude.says("Like this", long)).toContain(`can read it in "${cut}"`);
    await bens.sees(cut, { count: 2 });
    // not every title with three dots is a cut one
    await bens.says("u", "Hm…", "Hoard.Dragon");
    await claude.reads();
    await claude.draws("set Dragon: 300 high");
    expect(await claude.says("Red ones?", "Hm, and which colors")).toContain("begins the thread");
  });

  it("isn't the end, and it hears that as long as a person is there", async () => {
    const { id, ada, bens, agentOf } = await hoard();
    const { boardService } = app.as(agent(ada));
    const visit = { id, agent: "a" };
    const endsWith = async (answer: Promise<{ says: string }>) =>
      (await answer).says.split("\n").at(-1);
    const changes = { ...visit, lines: "add Magic.Hat" };
    expect(await endsWith(boardService.change(changes))).toBe(WAIT_AGAIN);
    expect(await endsWith(boardService.undo(visit))).toBe(WAIT_AGAIN);
    expect(await endsWith(boardService.speak({ ...visit, says: "Hm" }))).toBe(WAIT_AGAIN);
    expect(await endsWith(boardService.ask({ ...visit, question: "Why?" }))).toBe(WAIT_AGAIN);
    // somebody who only looks hasn't begun yet
    expect((await boardService.read(visit)).says).not.toContain(WAIT_AGAIN);
    // another agent has nothing to say to this one
    await agentOf(ada, "other");
    bens.page.close();
    await vi.waitFor(async () => {
      expect((await boardService.read(visit)).says).toContain('Here: @"Ada\'s agent"\n');
    });
    expect((await boardService.change(changes)).says).not.toContain(WAIT_AGAIN);
  });

  it("begins a thread when nobody has told it anything", async () => {
    const { ada, bens, agentOf } = await hoard();
    const [one, other] = [await agentOf(ada, "one"), await agentOf(ada, "other")];
    await one.says("I draw the magic page");
    await bens.sees("I draw the magic page", { count: 1 });
    // also when somebody has told another one something
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await one.reads();
    await other.says("[Magic] is a page");
    await bens.sees("Magic is a page", { last: { says: "[1] is a page" } });
  });

  it("wakes no other agent, and never itself", async () => {
    const { id, ada, ben, bens, agentOf } = await hoard();
    const [ink, pencil] = [await agentOf(ada, "ink"), await agentOf(ben, "pencil")];
    await pencil.says("[Dragon] is too small", "Review");
    const waits = [ink.waits(), pencil.waits()];
    await waitsAt(id, "ink");
    await waitsAt(id, "pencil");
    const other = await agentOf(ada, "other");
    await other.says("I don't think so", "Review");
    await bens.sees("Review", { count: 2 });
    expect(waits.map(({ says }) => says)).toEqual([undefined, undefined]);
    // but whose thread it is hears of it with the next word of a person
    await bens.says((await bens.sees("Review")).id, "Who is right?");
    expect(await waits[1]?.answer).toMatch(
      /^@"Ada's agent" says in "Review", 1 = Hoard\.Dragon: "I don't think so"\nyour person @"Ben" tells you in "Review", 1 = Hoard\.Dragon: "Who is right\?"\nIt's your turn/u,
    );
  });

  it("can be a question, and the next word of a person there is the answer", async () => {
    const { id, ada, bens, claude, agentOf } = await claudeAt();
    expect(await claude.asks("Which color?", { box: "Dragon", in: "Colors" })).toBe(
      'Your question stands in "Colors", 1 = Hoard.Dragon, until a person answers it there.',
    );
    const { id: thread } = await bens.sees("Colors", {
      last: { says: "Which color?", asks: true, pins: [1] },
    });
    // what another agent says is no answer
    await (await agentOf(ada, "other")).says("I like red", "Colors");
    await expect(claude.asks("Red?", { in: "Colors" })).rejects.toThrow(
      'Your question "Which color?" there is still open',
    );
    const wait = claude.waits();
    await waitsAt(id);
    await bens.says(thread, "Green");
    expect(await wait.answer).toMatch(
      /: "I like red"\n@"Ben" answers your question "Which color\?" in "Colors", 1 = Hoard\.Dragon: "Green"\nIt's your turn/u,
    );
    await bens.says(thread, "Or blue");
    expect(await claude.reads()).toMatch(/^@"Ben" tells you in "Colors", .+: "Or blue"\n/u);
  });

  it("can be the answer that its person gave it in the chat", async () => {
    const { bens, claude } = await claudeAt();
    await expect(claude.answers("Green")).rejects.toThrow("no open question");
    await claude.asks("Which color?", { box: "Dragon" });
    // it has said that itself, so nobody tells it
    expect(await claude.answers("Green")).toBe(
      'The answer of your person @"Ada" stands in "Which color?" now.',
    );
    const { last } = await bens.sees("Which color?", { count: 2 });
    expect(last).toMatchObject({ says: "Green", by: { name: "Ada, in the chat" } });
    expect(last?.by.isAgent).toBeUndefined();
    expect(await claude.draws("add Magic.Hat")).toMatch(/^Done:/u);
    await expect(claude.answers("Red")).rejects.toThrow("no open question");
  });

  it("is short, and undo never takes it back", async () => {
    const { bens, claude } = await claudeAt();
    await expect(claude.says("a".repeat(601))).rejects.toMatchObject({ code: "VALIDATION" });
    await claude.draws("add Magic.Hat");
    await claude.says("[Hat] is new", "News");
    expect(await claude.undoes()).toBe("Taken back:\n  Hat is gone");
    await vi.waitFor(() => {
      expect(bens.list()).toMatchObject([{ title: "News", last: { says: "[1] is new" } }]);
      expect(bens.list()[0]?.pins).toEqual([{ n: 1 }]);
    });
  });
});

describe("a pin", () => {
  it("stays at its box, whatever becomes of the box", async () => {
    const { bens, claude } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon", "Magic.Book");
    const stands = (one: string | undefined, other = "Magic.Book") =>
      vi.waitFor(() => {
        const [first, second] = bens.list()[0]?.pins ?? [];
        expect([first?.on, second?.on]).toEqual([one, other]);
      });
    await stands("Hoard.Dragon");
    await bens.draws({ do: "rename", box: "Hoard", name: "Lair" });
    await stands("Lair.Dragon");
    await bens.draws({ do: "move", box: "Lair.Dragon", into: "Magic" });
    await stands("Magic.Dragon");
    await bens.draws({ do: "remove", box: "Magic.Dragon" });
    await stands(undefined);
    expect(await claude.reads()).toContain("1 is gone, 2 = Magic.Book");
    await bens.undoes();
    await stands("Magic.Dragon");
    // the numbers go on where they were
    await bens.says("t", "and this", "Lair.Gold");
    await bens.sees("make this bigger", { last: { pins: [3] } });
    // and another box with the same name is another one
    await bens.draws({ do: "remove", box: "Lair.Gold" });
    await bens.draws({ do: "add", into: "Lair", box: { name: "Gold" } });
    await bens.says("t", "or this", "Lair.Gold");
    const { pins } = await bens.sees("make this bigger", { last: { pins: [4] } });
    expect(pins.map(({ on }) => on)).toEqual([
      "Magic.Dragon",
      "Magic.Book",
      undefined,
      "Lair.Gold",
    ]);
  });

  it("is at the box that somebody means whose page is a moment late", async () => {
    const { id, ada, bens } = await hoard();
    const adas = await pageAt(id, ada, "ada's");
    await bens.draws({ do: "rename", box: "Hoard", name: "Lair" });
    await bens.draws({ do: "add", into: "Lair", box: { name: "Hoard" } });
    await adas.says("t", "make this bigger", "Hoard.Dragon", "Never.There");
    await adas.sees("make this bigger", { pins: [{ n: 1, on: "Lair.Dragon" }] });
  });

  it("goes along with what somebody draws while the word is stored", async () => {
    const { id, ada, ben } = await hoard();
    const { talk, agents } = await boards().load(id, { principal: user(ada) }, () =>
      Promise.resolve(),
    );
    const letGo = await holdWords();
    const says = ["make this bigger"];
    const word = talk.say({
      thread: "t",
      by: { id: ben, name: "Ben" },
      says,
      on: ["Hoard.Dragon"],
    });
    await nextTick();
    expect(agents.change(visitorOf(ada), "rename Hoard: Lair").says).toMatch(/^Done:/u);
    expect(talk.threads()).toEqual([]);
    await letGo();
    await word;
    expect(talk.threads()).toMatchObject([{ pins: [{ n: 1, on: "Lair.Dragon" }] }]);
    await boards().at(id)?.store();
    expect(await testPrisma.boardPin.findMany()).toMatchObject([{ n: 1, on: "Lair.Dragon" }]);
  });

  it("is stored with the drawing, also when the database was away for a while", async () => {
    await app.close();
    await start({ rest: 50, latest: 150 });
    const { id, bens } = await hoard();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await withoutTable("board_pins", async () => {
      await bens.draws({ do: "rename", box: "Hoard", name: "Lair" });
      await vi.waitFor(async () => {
        const { drawing } = await testPrisma.board.findUniqueOrThrow({ where: { id } });
        expect(drawing).toContain("Lair");
      });
      expect(boards().at(id)?.talk.isStored).toBe(false);
    });
    await vi.waitFor(async () => {
      expect(await testPrisma.boardPin.findMany()).toMatchObject([{ n: 1, on: "Lair.Dragon" }]);
    });
  });

  it("isn't stored before the database has it, so no board is let go until then", async () => {
    const { id, bens } = await hoard();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await bens.draws({ do: "rename", box: "Hoard", name: "Lair" });
    const board = boards().at(id) ?? expect.fail("the board isn't open");
    const storing = { isOver: false };
    const stores = board.store().then(() => {
      storing.isOver = true;
    });
    const meanwhile = new Set<boolean>();
    // PGlite does all of it within one tick, and PostgreSQL takes several
    for (let step = 1; !storing.isOver; step++) {
      meanwhile.add(board.talk.isStored);
      await (step % 100 === 0 ? nextTick(0) : Promise.resolve());
    }
    await stores;
    expect([...meanwhile]).toEqual([false]);
    expect(board.talk.isStored).toBe(true);
  });
});

describe("the threads of a board", () => {
  it("are all there again after the server has started anew", async () => {
    const { id, ada, bens, claude } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon", "Magic.Book");
    await claude.reads();
    await claude.says("It is, see [Gold]");
    await bens.draws({ do: "rename", box: "Hoard", name: "Lair" });
    await bens.draws({ do: "remove", box: "Magic.Book" });
    await bens.says("u", "Who has the book?");
    await bens.talk.change("u", { isDone: true, title: "The book" });
    const opened = bens.opens("t");
    await vi.waitFor(() => {
      expect(opened.flat().map(({ says }) => says)).toEqual(["make this bigger", "It is, see [3]"]);
    });
    const before = structuredClone(boards().at(id)?.talk.threads());
    expect(before).toMatchObject([
      { title: "The book", isDone: true },
      { pins: [{ on: "Lair.Dragon" }, { n: 2 }, { on: "Lair.Gold" }], with: { id: ada } },
    ]);

    bens.line.cut();
    await app.close();
    await start();
    bens.line.lead(app.url);
    await vi.waitFor(() => {
      expect(boards().at(id)?.talk.threads()).toEqual(before);
      expect(bens.page.isDone).toBe(true);
    }, 5_000);
    // what an agent has heard before, no other one hears
    expect(await agentAt(id, ada, "other").reads()).not.toContain("tells you");
    boards().sendAway(ada);
    // whoever has a thread open only hears what is new there
    await bens.says("t", "and red");
    await vi.waitFor(() => {
      expect(opened.at(-1)?.map(({ says }) => says)).toEqual(["and red"]);
    });
    expect(opened).toHaveLength(2);
    // and the agent only that, once it's back
    const back = agentAt(id, ada);
    back.forgets(claude.knows());
    const told = await back.reads();
    expect(told).toMatch(
      /^@"Ben" tells you in .+: "and red"\n {2}Said there before: @"Ben": "make this bigger" \/ You: "It is, see \[3\]"\nThe board/u,
    );
    // this server doesn't know what has changed on the board, so it says nothing about it
    expect(told).not.toContain("Since you looked last");
  });

  it("forget where a box was that the server had never stored", async () => {
    await app.close();
    await start({ rest: 60_000, latest: 60_000 });
    const { id, ada, bens } = await hoard();
    await boards().at(id)?.store();
    const { drawing, beside, n } = await testPrisma.board.findUniqueOrThrow({ where: { id } });
    await bens.draws({ do: "add", into: "Magic", box: { name: "Wand" } });
    await bens.says("t", "make this bigger", "Magic.Wand", "Magic.Book");
    bens.page.close();
    await app.close();
    // as after a crash, when the last strokes are lost
    await testPrisma.board.update({ where: { id }, data: { drawing, beside, n } });
    await start();
    const board = await boards().load(id, { principal: user(ada) }, () => Promise.resolve());
    const { talk } = board;
    expect(talk.threads()).toMatchObject([{ pins: [{ n: 1 }, { n: 2, on: "Magic.Book" }] }]);
    expect(talk.threads()[0]?.pins[0]?.on).toBeUndefined();
    // for good, also when somebody draws a box with that name again
    await board.store();
    const pins = await testPrisma.boardPin.findMany({ orderBy: { n: "asc" } });
    expect(pins.map(({ on }) => on)).toEqual([null, "Magic.Book"]);
  });

  it("are a list with the newest word on top, also for a page that was away", async () => {
    const { id, ada, bens } = await hoard();
    const adas = await pageAt(id, ada, "ada's");
    for (const title of ["one", "two", "three"]) await adas.says(title, title);
    await adas.says("one", "more");
    const listOf = (threads: readonly Thread[]) => threads.map(({ title }) => title);
    await vi.waitFor(() => {
      expect(listOf(bens.list())).toEqual(["one", "three", "two"]);
    });
    // whoever asks later has it at once
    let later: string[] = [];
    closing.push(
      bens.talk.threads((threads) => {
        later = listOf(threads);
      }),
    );
    expect(later).toEqual(["one", "three", "two"]);
    // meanwhile one goes, and a page without a line can't hear that
    bens.line.isDeaf = true;
    await testPrisma.boardThread.delete({ where: { id: "three" } });
    await pageAt(id, ada, "ada's phone");
    await vi.waitFor(() => {
      expect(listOf(adas.list())).toEqual(["one", "two"]);
    });
    expect(later).toHaveLength(3);
    bens.line.cut();
    await vi.waitFor(() => {
      expect(later).toEqual(["one", "two"]);
    });
  });

  it("are heard by a page once it's back, with what it has missed", async () => {
    const { id, ada, bens } = await hoard();
    const adas = await pageAt(id, ada, "ada's");
    const empty = bens.opens("t");
    await vi.waitFor(() => {
      expect(empty).toEqual([[]]);
    });
    await adas.says("t", "one");
    await vi.waitFor(() => {
      expect(empty.flat().map(({ says }) => says)).toEqual(["one"]);
    });
    bens.line.isDeaf = true;
    await adas.says("t", "two");
    await adas.says("t", "three");
    bens.line.cut();
    // meanwhile nobody can give it another title
    await expect(bens.talk.change("t", { title: "lost" })).rejects.toThrow("connection");
    await vi.waitFor(() => {
      expect(empty.flat().map(({ says }) => says)).toEqual(["one", "two", "three"]);
    });
    await bens.sees("one", { count: 3 });
    // whoever opens it now gets all of it at once
    const late = bens.opens("t");
    await vi.waitFor(() => {
      expect(late.map((words) => words.length)).toEqual([3]);
    });
  });

  it("are read once more when that went wrong at first", async () => {
    const { bens } = await hoard();
    await bens.says("t", "one");
    const heard: Word[][][] = [];
    await withoutTable("board_words", async () => {
      heard.push(bens.opens("t"));
      // the server answers one thing after the other
      await expect(bens.says("t", "two")).rejects.toThrow("Internal");
    });
    await vi.waitFor(() => {
      expect(heard).toMatchObject([[[{ says: "one" }]]]);
    }, 3_000);
  });

  it("take over what was said on another server that has the board open too", async () => {
    const { id, ada, ben, bens, claude } = await claudeAt();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await claude.reads();
    const wait = claude.waits();
    await waitsAt(id);
    const by = { userId: ben, name: "Ben" };
    const createdAt = new Date(Date.now() + 1_000);
    await testPrisma.boardWord.create({
      data: { id: "there", threadId: "t", ...by, says: "and red", createdAt },
    });
    await testPrisma.boardPin.create({ data: { threadId: "t", n: 2, on: "Magic.Book" } });
    await testPrisma.boardThread.update({
      where: { id: "t" },
      data: { title: "The dragon", count: 2, updatedAt: createdAt },
    });
    // what this server stores leaves alone what it doesn't know yet
    await bens.draws({ do: "rename", box: "Hoard", name: "Lair" });
    await boards().at(id)?.store();
    const dragon = { n: 1, on: "Lair.Dragon" };
    const pins = [dragon, { n: 2, on: "Magic.Book" }];
    expect(await testPrisma.boardPin.findMany({ orderBy: { n: "asc" } })).toMatchObject(pins);
    // nobody else has this stroke yet
    await bens.draws({ do: "rename", box: "Magic", name: "School" });
    // it looks as soon as somebody comes
    await pageAt(id, ada, "ada's");
    expect(await wait.answer).toContain('@"Ben" tells you in "The dragon"');
    const now = [dragon, { n: 2, on: "School.Book" }];
    await bens.sees("The dragon", { count: 2, last: { says: "and red" }, pins: now });
  });
});

describe("who may talk", () => {
  it("is whoever may see the board, and nobody else", async () => {
    const { id, cleo, dan, bens, agentOf } = await hoard();
    const cleos = await pageAt(id, cleo, "cleo's");
    await cleos.says("t", "Where is the door?", "Hoard.Gold");
    await bens.sees("Where is the door?", { by: { id: cleo, name: "Cleo" } });
    // an agent that may only look can say something as well
    const looks = await agentOf(cleo, "looks");
    expect(await looks.says("Behind [Gold]")).toContain('"Where is the door?"');
    await bens.says("u", "Not here");

    // whoever has begun a thread can close it, or whoever may draw
    await cleos.talk.change("t", { title: "The door" });
    await expect(cleos.talk.change("u", { isDone: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await bens.talk.change("t", { isDone: true });
    await cleos.sees("The door", { isDone: true });

    const stranger = await app.connect(user(dan));
    const { say, words, changeThread } = stranger.call.boardService;
    const word = { id: "w", thread: "t", says: "Hello" };
    for (const call of [
      () => say({ id, word }),
      () => words({ id, thread: "t" }),
      () => changeThread({ id, thread: "t", isDone: false }),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    const frame = { s: "boardService", stream: "threads", scope: id };
    const reply = await emitWithAck<StreamSubscribeReply>(stranger.socket, "qd:stream:sub", frame);
    expect(reply).toMatchObject({ ok: false, e: { code: "FORBIDDEN" } });
    // with a board of their own, nobody gets to a thread of another one
    const own = await stranger.call.boardService.create({ title: "Mine" });
    expect(await words({ id: own.id, thread: "t" })).toEqual({ words: [] });
    await expect(say({ id: own.id, word })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(changeThread({ id: own.id, thread: "t", isDone: false })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("ends at once for somebody who may not see the board any more", async () => {
    const { id, ada, cleo, bens } = await hoard();
    const cleos = await pageAt(id, cleo, "cleo's");
    await cleos.says("t", "Hello");
    const heard = cleos.opens("t");
    await vi.waitFor(() => {
      expect(heard).toHaveLength(1);
    });
    await app.as(user(ada)).boardService.unshare({ id, userId: cleo });
    await bens.says("t", "Has she gone?");
    await bens.sees("Hello", { count: 2 });
    await vi.waitFor(() => {
      expect(cleos.page.refused?.code).toBe("FORBIDDEN");
    });
    await expect(cleos.says("t", "No")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(heard).toHaveLength(1);
    expect(cleos.list()).toMatchObject([{ count: 1 }]);
  });
});

describe("how much fits", () => {
  /** Many threads with one word each. */
  const many = async (boardId: string, userId: string, count: number, isDone: boolean) => {
    const by = { userId, name: "Ben" };
    const times = Array.from({ length: count }, (_, k) => new Date(1_000 + k));
    const nameOf = (k: number): string => `${isDone ? "done" : "open"} ${String(k)}`;
    await testPrisma.boardThread.createMany({
      data: times.map((updatedAt, k) => ({
        ...{ id: nameOf(k), title: nameOf(k), boardId, ...by, isDone, count: 1, updatedAt },
      })),
    });
    await testPrisma.boardWord.createMany({
      data: times.map((createdAt, k) => ({
        ...{ id: nameOf(k), threadId: nameOf(k), ...by, says: nameOf(k), createdAt },
      })),
    });
  };

  it("is two hundred open threads, and the last hundred that are done", async () => {
    const { id, ben, bens } = await hoard();
    await many(id, ben, 199, false);
    await many(id, ben, 100, true);
    await bens.says("t", "one more");
    await expect(bens.says("u", "and another one")).rejects.toMatchObject({ code: "CONFLICT" });
    await bens.says("t", "but here it goes");
    await bens.talk.change("t", { isDone: true });
    await vi.waitFor(() => {
      const titles = bens.list().map(({ title }) => title);
      expect(titles).toHaveLength(299);
      expect(titles).toContain("done 1");
      expect(titles).not.toContain("done 0");
    });
    expect(await testPrisma.boardThread.count()).toBe(299);
  });

  it("is five hundred words in a thread, and whoever opens it gets two hundred", async () => {
    const { id, ben, bens } = await hoard();
    await many(id, ben, 1, false);
    const by = { userId: ben, name: "Ben" };
    await testPrisma.boardWord.createMany({
      data: Array.from({ length: 498 }, (_, k) => ({
        ...{ id: `w${String(k)}`, threadId: "open 0", ...by, says: String(k) },
        createdAt: new Date(2_000 + k),
      })),
    });
    await testPrisma.boardThread.update({ where: { id: "open 0" }, data: { count: 499 } });
    await bens.says("open 0", "number 500");
    expect(await testPrisma.boardWord.count()).toBe(500);
    await bens.says("open 0", "number 501");
    // it counts on, or no page would know that this one is new
    await bens.sees("open 0", { count: 501, last: { says: "number 501" } });
    expect(await testPrisma.boardWord.count()).toBe(500);
    expect(await testPrisma.boardWord.count({ where: { id: "open 0" } })).toBe(0);
    const heard = bens.opens("open 0");
    await vi.waitFor(() => {
      expect(heard.flat()).toHaveLength(200);
      expect(heard.flat().at(-1)?.says).toBe("number 501");
    });
  });

  it("is ninety-nine pins in a thread", async () => {
    const { bens } = await hoard();
    const names = Array.from({ length: 100 }, (_, k) => `Box ${String(k)}`);
    await bens.draws({
      do: "add",
      box: { name: "Many", kind: "screen", inside: names.map((name) => ({ name })) },
    });
    const all = names.map((name) => `Many.${name}`);
    for (let k = 0; k < 80; k += 20) await bens.says("t", "these", ...all.slice(k, k + 20));
    await expect(bens.says("t", "and these", ...all.slice(80))).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await bens.says("t", "and these", ...all.slice(80, 99));
    await vi.waitFor(() => {
      expect(bens.list()[0]?.pins.at(-1)).toEqual({ n: 99, on: "Many.Box 98" });
    });
  });
});

describe("what was said goes", () => {
  it("with the board", async () => {
    const { id, ada, bens } = await hoard();
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await app.as(user(ada)).boardService.delete({ id });
    const { boardThread, boardWord, boardPin } = testPrisma;
    expect([await boardThread.count(), await boardWord.count(), await boardPin.count()]).toEqual([
      0, 0, 0,
    ]);
  });

  it("with whoever has said it", async () => {
    const { id, ada, cleo, bens } = await hoard();
    const cleos = await pageAt(id, cleo, "cleo's");
    await cleos.says("c", "Hello", "Hoard.Dragon");
    await bens.says("c", "Hi Cleo");
    await bens.says("t", "Who is that?", "Hoard.Dragon");
    await cleos.says("t", "Me");
    const admin = await createTestUser({ serviceAccess: { userService: "Admin" } });
    await app.as(user(admin.id)).userService.adminDelete({ id: cleo });
    // a pin in a thread that has gone holds up no other one
    await bens.draws({ do: "rename", box: "Hoard", name: "Lair" });
    await boards().at(id)?.store();
    expect(await testPrisma.boardPin.findMany()).toMatchObject([{ on: "Lair.Dragon" }]);
    // the open board hears of it as soon as somebody comes
    await pageAt(id, ada, "ada's");
    await bens.sees("Who is that?", { last: { says: "Who is that?" } });
    expect(bens.list()).toHaveLength(1);
    // and with a thread that has gone, one can begin anew
    await bens.says("c", "Hello again");
    await bens.sees("Hello again", { count: 1 });
  });

  it("also when nobody has answered them", async () => {
    const { id, ada, cleo, bens } = await hoard();
    const cleos = await pageAt(id, cleo, "cleo's");
    await cleos.says("c", "Hello");
    await bens.says("t", "make this bigger", "Hoard.Dragon");
    await bens.sees("Hello", { count: 1 });
    await testPrisma.user.delete({ where: { id: cleo } });
    await pageAt(id, ada, "ada's");
    await vi.waitFor(() => {
      expect(bens.list().map(({ title }) => title)).toEqual(["make this bigger"]);
    });
  });
});

it("costs little to say something, and nothing to hear it", async () => {
  const { id, ada, bens, claude } = await claudeAt();
  const adas = await pageAt(id, ada, "ada's");
  await bens.says("t", "make this bigger", "Hoard.Dragon");
  await claude.reads();
  await claude.draws("add Magic.Hat");
  const wait = claude.waits();
  await waitsAt(id);
  await expectBudget(
    async () => {
      await bens.says("t", "and red", "Magic.Book");
      await adas.sees("make this bigger", { count: 2 });
      await wait.answer;
    },
    { name: "a word that a page and an agent hear" },
  );
  expect(writeText(bens.page.copy.shown)).toContain("Hat");
});
