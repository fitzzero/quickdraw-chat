// Boards over real sockets. Two pages draw on one board through quickdraw-ui's
// `Copy`, each on a line of its own that a test can cut. The three things that
// count: nothing that was drawn gets lost, nobody sees or changes more than
// they may, and a stroke stays cheap.

import {
  type CallReply,
  QuickdrawError,
  type StreamSubscribeReply,
} from "@fitzzero/quickdraw-core";
import {
  describeAccessMatrix,
  emitWithAck,
  expectBudget,
  streamFrames,
} from "@fitzzero/quickdraw-core/testing";
import { type Change, writeText } from "@fitzzero/quickdraw-ui/bones";
import { Room, type Sent, type Start } from "@fitzzero/quickdraw-ui/board";
import { testDb, testPrisma } from "@project/db/testing";
import { boardContract, boardStartSchema } from "@project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppPrincipal } from "../../quickdraw.js";
import { boardService } from "../../services/board/index.js";
import { readBoard } from "../../services/board/database.js";
import { boards, createBoards } from "../../services/board/rooms.js";
import { logger } from "../../utils/logger.js";
import { createTestUser } from "../factories/user-factory.js";
import {
  agent,
  startTestApp,
  subscribeEntity,
  user,
  type ApiConnection,
  type ApiTestApp,
  type StartOptions,
} from "../utils/app.js";
import { withKey } from "../utils/board-agent.js";
import { BoardPage } from "../utils/board-page.js";
import { takeATurn } from "../utils/board-turn.js";
import { Line } from "../utils/line.js";
import { newerTakesOver, otherServer, writeRow } from "../utils/other-server.js";
import { withoutTable } from "../utils/table-away.js";

const HOME: Change = { do: "add", box: { name: "Home", kind: "screen", wide: 390, high: 844 } };
/** What the server says when a board has no room for more. Only quickdraw-ui knows how much that is. */
const isFull = { wrong: [expect.stringMatching(/500,000 letters/)] };
/** Which words this version can have on a board, as a number. A stored one has to say that. */
const { words: WORDS = 0 } = new Room(undefined, Date.now).start();
/** As much as a remark can have. */
const LONG = "a".repeat(10_000);
const inHome = (name: string): Change => ({ do: "add", into: "Home", box: { name } });

let app: ApiTestApp;
const closing: (() => void)[] = [];

async function start(options: StartOptions = {}): Promise<void> {
  app = await startTestApp(options);
}
beforeEach(async () => {
  await start();
});
afterEach(async () => {
  for (const close of closing.splice(0)) close();
  await app.close();
  vi.restoreAllMocks();
});

/** A board of Ada's, on which Ben may draw and Cleo may look. */
async function shop() {
  const [ada, ben, cleo] = [
    await createTestUser({ name: "Ada" }),
    await createTestUser({ name: "Ben" }),
    await createTestUser({ name: "Cleo" }),
  ];
  const owner = app.as(user(ada.id)).boardService;
  const { id } = await owner.create({ title: "Shop" });
  await owner.share({ id, userId: ben.id, level: "Moderate" });
  await owner.share({ id, userId: cleo.id, level: "Read" });
  return { id, ada: ada.id, ben: ben.id, cleo: cleo.id, owner };
}

const codeOf = (error: unknown): unknown => (error instanceof QuickdrawError ? error.code : error);

/** A page at a board, and the line it hangs on. */
async function open(id: string, userId: string, name: string) {
  const line = await Line.open(app.url);
  const page = new BoardPage(line.url, id, name, { principal: user(userId) });
  closing.push(() => {
    page.close();
    line.close();
  });
  return { page, line };
}
type Opened = Awaited<ReturnType<typeof open>>;

const textOf = ({ page }: Opened): string => writeText(page.copy.shown).trim();
const rowOf = (id: string) => testPrisma.board.findUniqueOrThrow({ where: { id } });
const drawingOf = async (id: string): Promise<string> => (await rowOf(id)).drawing.trim();

/** The open board on the server, once its row has all of it. */
async function atRest(id: string) {
  const board = boards().at(id);
  if (board === undefined) throw new Error("Nobody has opened this board");
  await board.store();
  return board;
}

/** The whole board as the server has it, stored or not. */
async function seedOf(id: string, userId: string): Promise<Start> {
  const watcher = await app.connect(user(userId));
  const frame = { s: "boardService", stream: "strokes", scope: id };
  const reply = await emitWithAck<StreamSubscribeReply>(watcher.socket, "qd:stream:sub", frame);
  watcher.close();
  return boardStartSchema.parse(reply.ok ? reply.seed[0] : undefined);
}

/** The boxes on the page Home, by their names. */
function boxesIn(text: string): string[] {
  const [, ...rows] = text.split("\n").map((row) => row.trim());
  return rows.sort();
}

/** Every page has sent what it had, and all of them say the same. */
async function agreed(...pages: Opened[]): Promise<string> {
  const [first = ""] = await vi.waitFor(
    () => {
      const texts = pages.map(textOf);
      expect(pages.map(({ page }) => page.isDone)).not.toContain(false);
      expect(new Set(texts).size).toBe(1);
      return texts;
    },
    { timeout: 5_000 },
  );
  return first;
}

/** A connection that is at a board under a page's name, and sends its strokes without a copy. */
async function atBoard(id: string, userId: string, page: string) {
  const { call } = await app.connect(user(userId));
  await call.boardService.enter({ id, page });
  const { n: at } = await rowOf(id);
  let k = 0;
  return (...changes: Change[]) => {
    k += 1;
    const sent: Sent = { id: `${page} ${String(k)}`, page, at, changes };
    return call.boardService.stroke({ id, sent });
  };
}

/** Two pages with the same drawing before them: Ada's and Ben's. */
async function together(...changes: Change[]) {
  const board = await shop();
  const [ada, ben] = [
    await open(board.id, board.ada, "ada's"),
    await open(board.id, board.ben, "ben's"),
  ];
  ada.page.draw([HOME, ...changes]);
  await vi.waitFor(() => {
    expect(textOf(ben)).toContain("Home");
    // and each of them sees the other one's hand
    expect([ada.page.hands.has("ben's"), ben.page.hands.has("ada's")]).toEqual([true, true]);
  }, 3_000);
  await agreed(ada, ben);
  return { ...board, pageA: ada, pageB: ben };
}

describe("two at one board", () => {
  it("see each other's strokes at once, with their places and remarks", async () => {
    const { id, pageA, pageB, ben } = await together();
    pageB.page.draw([inHome("Menu")], {
      places: { Home: [40, 80] },
      notes: [{ id: "n1", says: "Is that all?", on: "Home.Menu" }],
    });
    await vi.waitFor(() => {
      expect(textOf(pageA)).toBe("Home: screen, 390 x 844\n  Menu");
    });
    expect(pageA.page.copy.places.get("Home")).toEqual([40, 80]);
    expect(pageA.page.copy.notes.get("n1")).toMatchObject({ says: "Is that all?", by: "Ben" });

    // somebody who comes later has all of it, and undo goes by page
    const late = await open(id, ben, "ben's phone");
    expect(await agreed(pageA, pageB, late)).toBe("Home: screen, 390 x 844\n  Menu");
    expect(late.page.copy.notes.get("n1")).toMatchObject({ on: "Home.Menu", by: "Ben" });
  });

  it.each<[what: string, before: Change[], ada: Change[], ben: Change[], after: string[]]>([
    [
      "one renames a box, the other makes it wider",
      [inHome("Box")],
      [{ do: "rename", box: "Home.Box", name: "Title" }],
      [{ do: "set", box: "Home.Box", facts: { wide: 280 } }],
      ["Title: 280 wide"],
    ],
    [
      "one carries a box away, the other draws into it",
      [inHome("Card"), inHome("Foot")],
      [{ do: "move", box: "Home.Card", into: "Home.Foot" }],
      [{ do: "add", into: "Home.Card", box: { name: "Save" } }],
      ["Foot\n    Card\n      Save"],
    ],
    [
      "both rename it",
      [inHome("Box")],
      [{ do: "rename", box: "Home.Box", name: "First" }],
      [{ do: "rename", box: "Home.Box", name: "Second" }],
      ["First", "Second"],
    ],
    [
      'both draw a "Box" in the same place',
      [],
      [{ do: "add", into: "Home", box: { name: "Box", wide: 120 } }],
      [{ do: "add", into: "Home", box: { name: "Box", wide: 200 } }],
      ["Box: 120 wide\n  Box 2: 200 wide", "Box: 200 wide\n  Box 2: 120 wide"],
    ],
  ])("%s, in the same moment", async (_what, before, adas, bens, after) => {
    const { pageA, pageB } = await together(...before);
    pageA.page.draw(adas);
    pageB.page.draw(bens);
    const text = await agreed(pageA, pageB);
    expect(after.map((lines) => `Home: screen, 390 x 844\n  ${lines}`)).toContain(text);
  });

  it("see each other's hands, also when something else goes out in the same moment", async () => {
    const { id, ada, ben } = await shop();
    const [one, other] = [await open(id, ada, "ada's"), await open(id, ben, "ben's")];
    await agreed(one, other);
    for (const x of [1, 2, 3]) {
      void one.page.wire.talk.change("none", { title: "Hm" }).catch(() => undefined);
      one.page.wire.hand({ at: [x, 0] });
      await vi.waitFor(() => {
        expect(other.page.hands.get("ada's")).toMatchObject({ at: [x, 0] });
      });
    }
  });

  it("see the thin lines that the other one's draft has clicked into, and a hand without any", async () => {
    const { id, ada, ben } = await shop();
    const [one, other] = [await open(id, ada, "ada's"), await open(id, ben, "ben's")];
    await agreed(one, other);
    // A page that was opened before there were lines sends none. The last one takes them away again
    const plain = { does: "draws", draft: [406, 0, 390, 844] } as const;
    const lined = { ...plain, lines: [[390, 422, 406, 422, "16"]] } as const;
    for (const hand of [plain, lined, plain]) {
      one.page.wire.hand(hand);
      await vi.waitFor(() => {
        expect(other.page.hands.get("ada's")).toEqual({
          by: { id: ada, name: "Ada" },
          page: "ada's",
          ...hand,
        });
      });
    }
  });

  it("can't take away what the other one types in, until the hand is gone", async () => {
    const { ben, pageA, pageB } = await together(inHome("Title"));
    pageB.page.wire.hand({ box: "Home.Title", does: "types", words: "Cha" });
    await vi.waitFor(() => {
      expect(pageA.page.hands.get("ben's")).toMatchObject({ does: "types", words: "Cha" });
    });
    pageA.page.draw([{ do: "remove", box: "Home.Title" }]);
    await vi.waitFor(() => {
      expect(pageA.page.said).toEqual(["Ben is typing in Title right now"]);
    });
    expect(await agreed(pageA, pageB)).toContain("Title");

    // Ben's page goes, and the others hear that by its hand with nothing in it
    pageB.page.close();
    await vi.waitFor(() => {
      expect(pageA.page.hands.get("ben's")).toEqual({
        by: { id: ben, name: "Ben" },
        page: "ben's",
      });
    });
    pageA.page.draw([{ do: "remove", box: "Home.Title" }]);
    expect(await agreed(pageA)).toBe("Home: screen, 390 x 844");
  });

  it("hear in a word of its own when a box is gone that they wanted to change", async () => {
    const { id, ada, ben } = await shop();
    const [adas, bens] = [await atBoard(id, ada, "ada's"), await atBoard(id, ben, "ben's")];
    await adas(HOME, inHome("Menu"));
    await bens({ do: "remove", box: "Home.Menu" });
    // A page needn't read a sentence for that, which says it in other words one day
    expect(await adas({ do: "set", box: "Home.Menu", facts: { wide: 80 } })).toEqual({
      isGone: true,
      wrong: ['no box is called "Home.Menu"'],
    });
  });

  it("get back with undo what they took away, as the other one had left it", async () => {
    const { pageA, pageB } = await together(inHome("Card"));
    pageB.page.draw([{ do: "add", into: "Home.Card", box: { name: "Save", wide: 80 } }]);
    const asBenLeftIt = await vi.waitFor(() => {
      expect(textOf(pageA)).toContain("Save");
      return textOf(pageA);
    });
    pageA.page.draw([{ do: "remove", box: "Home.Card" }]);
    expect(await agreed(pageA, pageB)).toBe("Home: screen, 390 x 844");
    pageA.page.undo();
    await vi.waitFor(() => {
      expect(textOf(pageB)).toBe(asBenLeftIt);
    });
  });
});

/** The server goes and another one comes, as in a deploy. It has nothing but the database. */
async function restart(...lines: Line[]): Promise<void> {
  await app.close();
  await start();
  for (const line of lines) line.lead(app.url);
}

describe("nothing that was drawn gets lost", () => {
  it("when the server stops in the middle and starts again", async () => {
    const { id, pageA, pageB } = await together();
    const names: string[] = [];
    const drawing = [pageA, pageB].map(async ({ page }) => {
      for (let k = 1; k <= 25; k++) {
        const name = `${page.name.slice(0, 3)} ${String(k)}`;
        names.push(name);
        page.draw([inHome(name)]);
        await new Promise((resolve) => {
          setTimeout(resolve, 10);
        });
      }
    });
    await vi.waitFor(() => {
      expect(names.length).toBeGreaterThan(15);
    });
    await restart(pageA.line, pageB.line);
    await Promise.all(drawing);

    const text = await agreed(pageA, pageB);
    expect(boxesIn(text)).toEqual(names.sort());
    expect([...pageA.page.said, ...pageB.page.said]).toEqual([]);

    // and once more, with nobody there
    pageA.page.close();
    pageB.page.close();
    await restart();
    expect(await drawingOf(id)).toBe(text);
  });

  it("when a page loses its connection before its stroke has arrived", async () => {
    const { pageA, pageB } = await together();
    pageA.line.isMute = true;
    pageA.page.draw([inHome("Lost")]);
    pageA.page.draw([inHome("Next")]);
    // the other one goes on meanwhile
    pageB.page.draw([inHome("Menu")]);
    await agreed(pageB);
    pageA.line.cut();
    expect(boxesIn(await agreed(pageA, pageB))).toEqual(["Lost", "Menu", "Next"]);
  });

  it("nor is it there twice, when only the answer got lost and the page sends it again", async () => {
    const { pageA, pageB } = await together();
    pageA.line.isDeaf = true;
    pageA.page.draw([inHome("Once")]);
    await vi.waitFor(() => {
      expect(textOf(pageB)).toContain("Once");
    });
    pageB.page.draw([inHome("Menu")]);
    await agreed(pageB);
    pageA.line.cut();
    expect(boxesIn(await agreed(pageA, pageB))).toEqual(["Menu", "Once"]);
  });

  it("nor when a page misses a stroke of somebody else", async () => {
    const { id, ada, ben } = await shop();
    const [one, other] = [await open(id, ada, "ada's"), await open(id, ben, "ben's")];
    await agreed(one, other);
    one.page.draw([HOME]);
    one.page.wire.hand({ box: "Home", does: "looks" });
    await agreed(one, other);
    const seen: unknown[] = [];
    other.page.wire.line(({ isUp }) => seen.push(isUp));
    other.page.wire.hands((hand) => seen.push(hand.box));

    other.page.losesNext = true;
    one.page.draw([inHome("Menu")]);
    await agreed(one);
    expect(textOf(other)).not.toContain("Menu");
    one.page.draw([inHome("List")]);
    expect(boxesIn(await agreed(one, other))).toEqual(["List", "Menu"]);
    // it goes on from there, and nobody has noticed anything
    other.page.draw([inHome("Foot")]);
    one.page.draw([inHome("Head")]);
    expect(boxesIn(await agreed(one, other))).toEqual(["Foot", "Head", "List", "Menu"]);
    expect(seen).toEqual([true]);
    expect(other.page.hands.get("ada's")).toMatchObject({ box: "Home" });
  });

  it("nor when the server stops right after it took the stroke", async () => {
    const { pageA, pageB } = await together();
    pageA.line.isDeaf = true;
    pageA.page.draw([inHome("Once")]);
    pageA.page.draw([inHome("Next")]);
    await vi.waitFor(() => {
      expect(textOf(pageB)).toContain("Once");
    });
    const restarted = restart(pageA.line, pageB.line);
    pageA.line.cut();
    await restarted;
    expect(boxesIn(await agreed(pageA, pageB))).toEqual(["Next", "Once"]);
    expect(pageA.page.said).toEqual([]);
  });

  it("nor is it there twice after a restart, however much others have drawn meanwhile", async () => {
    const { id, ada, ben } = await shop();
    const first: Sent = { id: "first", page: "ada's", at: 0, changes: [HOME] };
    const { call } = await app.connect(user(ada));
    await call.boardService.enter({ id, page: "ada's" });
    expect(await call.boardService.stroke({ id, sent: first })).toEqual({ n: 1, wrong: [] });
    // The answer got lost, and others go on
    const bens = await atBoard(id, ben, "ben's");
    for (let wide = 1; wide <= 60; wide += 1) {
      await bens({ do: "set", box: "Home", facts: { wide } });
    }
    await app.close();
    await start();
    const again = await app.connect(user(ada));
    await again.call.boardService.enter({ id, page: "ada's" });
    const answer = await again.call.boardService.stroke({ id, sent: first });
    expect(answer).toEqual({ n: 1, wrong: [] });
    expect(await seedOf(id, ada)).toMatchObject({ n: 61, text: "Home: screen, 60 x 844\n" });
  });

  it("nor when a page is behind on a full board, and the server starts again", async () => {
    const { id, ada, ben } = await shop();
    const notes = Array.from({ length: 200 }, (_, k) => ({ id: `n${String(k)}`, says: LONG }));
    const beside = JSON.stringify({ beside: { notes } });
    await testPrisma.board.update({ where: { id }, data: { beside, drawing: "Home\n", n: 1 } });
    const adas = await atBoard(id, ada, "ada's");
    expect(await adas({ do: "rename", box: "Home", name: "Shop" })).toEqual({ n: 2, wrong: [] });
    await app.close();
    await start();
    // Ben's page hasn't heard yet what the box is called now
    const { call } = await app.connect(user(ben));
    await call.boardService.enter({ id, page: "ben's" });
    const changes: Change[] = [{ do: "remove", box: "Home" }];
    const sent: Sent = { id: "s", page: "ben's", at: 1, changes };
    expect(await call.boardService.stroke({ id, sent })).toEqual({ n: 3, wrong: [] });
  });

  it("nor when a page has no line, while a large page gets new names on a nearly full board", async () => {
    const { id, ada, ben } = await shop();
    // Less room is left than all the boxes of the page have letters in their addresses
    const notes = Array.from({ length: 49 }, (_, k) => ({ id: `n${String(k)}`, says: LONG }));
    notes.push({ id: "last", says: "a".repeat(9_000) });
    const boxes = Array.from({ length: 100 }, (_, k) => `  Box ${String(k)}`);
    const drawing = ["Home 0: screen", ...boxes, ""].join("\n");
    const beside = JSON.stringify({ beside: { notes } });
    await testPrisma.board.update({ where: { id }, data: { beside, drawing, n: 1 } });
    const { page, line } = await open(id, ada, "ada's");
    await agreed({ page, line });
    const bens = await atBoard(id, ben, "ben's");

    // nothing answers there
    line.lead("http://127.0.0.1:1");
    line.cut();
    await vi.waitFor(() => {
      expect(page.isDone).toBe(false);
    });
    page.draw([{ do: "add", box: { name: "Mine", kind: "screen" } }]);
    for (let k = 0; k < 10; k += 1) {
      const [box, name] = [`Home ${String(k)}`, `Home ${String(k + 1)}`];
      expect(await bens({ do: "rename", box, name })).toEqual({ n: k + 2, wrong: [] });
    }
    line.lead(app.url);
    await vi.waitFor(async () => {
      const { text } = await seedOf(id, ben);
      expect(text).toMatch(/^Home 10: screen\n/u);
      expect(text).toMatch(/^Mine: screen$/mu);
    }, 8_000);
    expect(page.said).toEqual([]);
  });

  it("because it's stored after a moment of rest, and also when nobody rests", async () => {
    await app.close();
    await start({ boards: { rest: 150, latest: 400 } });
    const { id, pageA } = await together();
    await vi.waitFor(async () => {
      expect(await drawingOf(id)).toBe("Home: screen, 390 x 844");
    });

    const { n } = await rowOf(id);
    for (let k = 1; k <= 30; k++) {
      pageA.page.draw([inHome(`Box ${String(k)}`)]);
      await new Promise((resolve) => {
        setTimeout(resolve, 30);
      });
    }
    // a second of drawing without a pause that is long enough
    expect((await rowOf(id)).n).toBeGreaterThan(n + 5);
  });

  it("because it's stored when the last page goes", async () => {
    await app.close();
    await start({ boards: { rest: 60_000, latest: 60_000 } });
    const { id, pageA, pageB } = await together();
    pageA.page.close();
    await vi.waitFor(() => {
      expect(pageB.page.hands.get("ada's")?.does).toBeUndefined();
    });
    expect((await rowOf(id)).n).toBe(0);
    pageB.page.close();
    await vi.waitFor(async () => {
      expect(await drawingOf(id)).toBe("Home: screen, 390 x 844");
    });
  });

  it("when the database is away for a while", async () => {
    await app.close();
    await start({ boards: { rest: 50, latest: 150 } });
    const { id, pageA } = await together();
    await vi.waitFor(async () => {
      expect((await rowOf(id)).n).toBe(1);
    });
    pageA.page.draw([inHome("Menu")]);
    await agreed(pageA);
    await withoutTable("boards", async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 200);
      });
    });
    await vi.waitFor(async () => {
      expect(await drawingOf(id)).toBe("Home: screen, 390 x 844\n  Menu");
    });
  });

  it("nor what is drawn while the server stops", async () => {
    const { id, pageA, pageB } = await together(inHome("Menu"));
    await boards().close();
    const stored = await drawingOf(id);
    expect(stored).toContain("Menu");
    // It takes nothing any more, since it couldn't promise to store that. The page keeps it
    pageA.page.draw([inHome("Late")]);
    pageB.page.draw([inHome("Later")]);
    await new Promise((resolve) => {
      setTimeout(resolve, 150);
    });
    expect([pageA.page.isDone, pageB.page.isDone, await drawingOf(id)]).toEqual([
      false,
      false,
      stored,
    ]);
    await restart(pageA.line, pageB.line);
    expect(boxesIn(await agreed(pageA, pageB))).toEqual(["Late", "Later", "Menu"]);
    expect([...pageA.page.said, ...pageB.page.said]).toEqual([]);
  });

  it("nor is a letter of it, because the row has all that quickdraw-ui says of a board", async () => {
    const names = ["Checkout → Paid", "The “new” one"];
    const pages = names.map((name): Change => ({ do: "add", box: { name, kind: "screen" } }));
    const { id, ada, ben, pageA, pageB } = await together(...pages);
    const bens = await atBoard(id, ben, "ben's phone");
    const sum = { name: "Sum", kind: "text", words: "“12 €” → paid" } as const;
    expect(await bens({ do: "add", into: "Checkout → Paid", box: sum })).toEqual({
      n: 2,
      wrong: [],
    });
    const board = await seedOf(id, ada);
    // Which words can be on it, and whose stroke it was whose id doesn't say that
    expect(board).toMatchObject({ words: WORDS, from: { 2: "ben's phone" } });

    await restart(pageA.line, pageB.line);
    expect(await readBoard(testDb, id)).toEqual(board);
    // Without its `words`, a row is taken for an older one, and both pages would be gone
    expect(await agreed(pageA, pageB)).toBe(board.text.trim());
    expect(pageA.page.copy.shown.boxes.map(({ name }) => name)).toEqual(["Home", ...names]);
    expect([...pageA.page.said, ...pageB.page.said]).toEqual([]);
  });

  it("nor what an older version has stored, with its names as they were", async () => {
    const { id, ada } = await shop();
    // As 2026.12.2 wrote it. It didn't say yet which words can be on a board
    await writeRow(id, {
      n: 2,
      text: "Home: screen, 390 x 844\n\nCheckout → Paid: screen\n  Sum: 80 wide\n",
      beside: { places: {}, notes: [{ id: "n", says: "Why?", on: "Checkout → Paid.Sum" }] },
      ...{ since: 0, moved: [], done: ["ada's:x1:1", "s"], runs: [[0, "x1"]] },
    });
    const page = await open(id, ada, "ada's");
    await agreed(page);
    page.page.draw([inHome("Menu")]);
    await agreed(page);
    expect(page.page.copy.shown.boxes.map(({ name }) => name)).toEqual(["Home", "Checkout → Paid"]);
    expect(page.page.copy.notes.get("n")?.on).toBe("Checkout → Paid.Sum");

    await app.close();
    await start();
    const stored = await readBoard(testDb, id);
    expect(stored).toMatchObject({ n: 3, words: WORDS });
    expect(stored?.done?.slice(0, 2)).toEqual(["ada's:x1:1", "s"]);
    expect(stored).not.toHaveProperty("original");
  });

  it("nor what nobody can read, which stays with the board until somebody has looked at it", async () => {
    const warned = vi.spyOn(logger, "warn").mockReturnValue();
    const { id, ada } = await shop();
    // Somebody has changed the row by hand
    const original = {
      text: "Home: screen, 390 x 844\n  Badge: 30 wide, shines\n",
      beside: { places: { Home: [40, 80] } },
    } as const;
    await writeRow(id, { n: 1, ...original, words: WORDS });
    const page = await open(id, ada, "ada's");
    await agreed(page);
    expect(warned.mock.calls[0]).toMatchObject([
      expect.stringContaining("can't be read"),
      { board: id, lines: 1, first: [{ line: 2 }] },
    ]);
    // However often somebody draws on, and the server starts again
    for (const name of ["Menu", "Foot"]) {
      page.page.draw([inHome(name)]);
      await agreed(page);
      await restart(page.line);
      await agreed(page);
    }
    expect(await readBoard(testDb, id)).toMatchObject({
      text: "Home: screen, 390 x 844\n  Badge: 30 wide\n  Menu\n  Foot\n",
      original,
    });
  });

  it("nor what somebody has drawn on a page that is older than its server", async () => {
    const { id, pageA, pageB } = await together();
    pageB.line.lead("http://127.0.0.1:1");
    pageB.line.cut();
    await vi.waitFor(() => {
      expect(pageB.page.isDone).toBe(false);
    });
    pageB.page.draw([inHome("Mine")]);
    // The API deploys before the web app does. It knows a word more, and one stands on the board
    const server = boards().at(id);
    if (server === undefined) throw new Error("Nobody has opened this board");
    const today = server.start.bind(server);
    vi.spyOn(server, "start").mockImplementation(() => {
      const { text, ...others } = today();
      return { ...others, text: text.replace("844", "844, shines"), words: WORDS + 1 };
    });
    pageA.page.draw([inHome("Theirs")]);
    pageB.line.lead(app.url);
    await vi.waitFor(() => {
      expect(pageB.page.isOld).toBe(true);
    });
    expect(boxesIn(await agreed(pageA, pageB))).toEqual(["Mine", "Theirs"]);
    // From then on, one only looks there
    pageB.page.draw([inHome("Late")]);
    expect(pageB.page.copy.mine).toEqual([]);
    expect([...pageA.page.said, ...pageB.page.said]).toEqual([]);
  });

  describe("during a deploy, when another server has the board open too", () => {
    beforeEach(async () => {
      await app.close();
      await start({ boards: { rest: 60_000, latest: 60_000 } });
    });

    /** The other server opens the board, once this one has stored what is there. */
    async function elsewhere(...[id, how]: Parameters<typeof otherServer>) {
      await atRest(id);
      return otherServer(id, how);
    }
    /** What the log says, by how that begins. */
    const logged = (
      warned: { readonly mock: { readonly calls: readonly unknown[][] } },
      begins: string,
    ) => warned.mock.calls.filter(([says]) => String(says).startsWith(begins));
    /** This server has stored all that the pages have, and everybody has what is in the row. */
    async function settled(id: string, ...pages: Opened[]): Promise<string> {
      await agreed(...pages);
      await atRest(id);
      await vi.waitFor(async () => {
        const { drawing, beside } = await rowOf(id);
        expect(pages.map(textOf)).toEqual(pages.map(() => drawing.trim()));
        // the remark that is drawn here each time
        expect(beside).toContain("here");
      }, 5_000);
      return agreed(...pages);
    }

    describe.each([
      ["in the same moment", false],
      ["before this one does", true],
    ] as const)("and that one draws %s", (_when, isFirst) => {
      /** Both servers draw. What this one has taken isn't stored yet when the other one is second. */
      async function bothDraw(
        { id, pageA, pageB }: Awaited<ReturnType<typeof together>>,
        ours: Parameters<BoardPage["draw"]>[],
        theirs: Change[],
      ): Promise<string> {
        const other = await elsewhere(id);
        if (isFirst) await other.draw(...theirs);
        for (const one of ours) pageB.page.draw(...one);
        await agreed(pageA, pageB);
        if (!isFirst) await other.draw(...theirs);
        return settled(id, pageA, pageB);
      }

      it("both are on the board", async () => {
        const board = await together();
        const notes = [{ id: "n", says: "here", on: "Home.Ours" }];
        const text = await bothDraw(board, [[[inHome("Ours")], { notes }]], [inHome("Theirs")]);
        expect(boxesIn(text)).toEqual(["Ours", "Theirs"]);
      });

      it("both boxes with the same name", async () => {
        const board = await together();
        const box = (wide: number): Change => ({
          do: "add",
          into: "Home",
          box: { name: "Box", wide },
        });
        const save: Change = { do: "add", into: "Home.Box", box: { name: "Save" } };
        const notes = [{ id: "n", says: "here", on: "Home.Box.Save" }];
        // what goes into ours doesn't land in theirs, and the remark goes along
        expect(await bothDraw(board, [[[box(120)]], [[save], { notes }]], [box(200)])).toBe(
          "Home: screen, 390 x 844\n  Box: 200 wide\n  Box 2: 120 wide\n    Save",
        );
        expect(board.pageA.page.copy.notes.get("n")?.on).toBe("Home.Box 2.Save");
      });

      it("and what was drawn into a box that has another name there", async () => {
        const board = await together(inHome("Menu"), inHome("Foot"));
        const save: Change = { do: "add", into: "Home.Menu", box: { name: "Save" } };
        const notes = [{ id: "n", says: "here", on: "Home.Menu" }];
        const text = await bothDraw(
          board,
          [[[save], { notes }]],
          [
            { do: "rename", box: "Home.Menu", name: "List" },
            { do: "move", box: "Home.List", into: "Home.Foot" },
          ],
        );
        expect(text).toBe("Home: screen, 390 x 844\n  Foot\n    List\n      Save");
        expect(board.pageA.page.copy.notes.get("n")?.on).toBe("Home.Foot.List");
      });

      it("and somebody hears of what can't be done there, or the log says it", async () => {
        const warned = vi.spyOn(logger, "warn").mockReturnValue();
        const board = await together(inHome("Menu"));
        const save: Change = { do: "add", into: "Home.Menu", box: { name: "Save" } };
        const text = await bothDraw(
          board,
          [[[inHome("Foot"), save], { notes: [{ id: "n", says: "here" }] }]],
          [{ do: "remove", box: "Home.Menu" }],
        );
        expect(text).toBe("Home: screen, 390 x 844\n  Foot");
        const why = 'no box is called "Home.Menu"';
        const lost = logged(warned, "A stroke got lost");
        if (isFirst) {
          expect(board.pageB.page.said).toEqual([
            expect.stringMatching(/^"Menu" was deleted by someone else/u),
            why,
          ]);
          expect(lost).toEqual([]);
        } else {
          expect(lost).toEqual([
            [expect.any(String), expect.objectContaining({ board: board.id, why: [why] })],
          ]);
        }
      });
    });

    it("and that one knows more of this one's strokes than this one thinks", async () => {
      const { id, ada, pageA, pageB } = await together(inHome("Menu"));
      const draw = await atBoard(id, ada, "ada's phone");
      const names = Array.from({ length: 60 }, (_, k) => `Box ${String(k + 1)}`);
      for (const name of names) await draw(inHome(name));
      await draw({ do: "rename", box: "Home.Menu", name: "List" }, inHome("Menu"));
      // a write has reached the database, and only its answer got lost
      await writeRow(id, await seedOf(id, ada));
      const other = await otherServer(id);
      await other.draw(inHome("Theirs"));
      // so this is the new Menu, and not the one that was renamed
      pageB.page.draw([{ do: "add", into: "Home.Menu", box: { name: "Save" } }], {
        notes: [{ id: "n", says: "here" }],
      });
      const text = await settled(id, pageA, pageB);
      expect(boxesIn(text)).toEqual([...names, "List", "Menu", "Save", "Theirs"].sort());
      expect(text).toContain("  Menu\n    Save");
    });

    it("and a page comes over from there, with something it hasn't sent yet", async () => {
      const { id, ben, pageA, pageB } = await together();
      const other = await elsewhere(id);
      await other.draw(inHome("Theirs"));
      const over = await open(id, ben, "ben's phone");
      over.page.copy.open(other.room.start());
      over.page.draw([inHome("Unsent")]);
      const pages = [pageA, pageB, over];
      expect(boxesIn(await agreed(...pages))).toEqual(["Theirs", "Unsent"]);
      expect(pages.flatMap(({ page }) => page.said)).toEqual([]);
    });

    describe("and that one is newer, and knows words that this one can't read", () => {
      /** The newer server draws on the board, and stores it. Answers its row. */
      async function newerDraws(id: string, ...changes: Change[]) {
        const newer = await elsewhere(id, { isNewer: true });
        await newer.draw(...changes);
        return rowOf(id);
      }
      /** These pages hear it. They are at the board all the same, and nobody has sent them away. */
      const hear = (...pages: Opened[]) =>
        vi.waitFor(() => {
          expect(pages.map(({ page }) => [page.isOld, page.refused])).toEqual(
            pages.map(() => [true, undefined]),
          );
        }, 3_000);
      /** This server stops, and hasn't changed a letter in the row. Then the newer one has the board. */
      async function newerStarts(row: Awaited<ReturnType<typeof rowOf>>, ...pages: Opened[]) {
        await app.close();
        expect(await rowOf(row.id)).toEqual(row);
        await newerTakesOver(row.id);
        await start();
        for (const { line } of pages) line.lead(app.url);
      }

      it("leaves it alone when somebody opens it", async () => {
        const { id, ada, ben } = await shop();
        const newer = await otherServer(id, { isNewer: true });
        await newer.draw(HOME);
        // with one of its words
        const data = { drawing: "Home: screen, 390 x 844, shines\n" };
        const row = await testPrisma.board.update({ where: { id }, data });
        const [one, other] = [await open(id, ada, "ada's"), await open(id, ben, "ben's")];
        await hear(one, other);
        // Nobody sees a board that is empty or lacks something, and takes it for the real one
        expect([one, other].map(({ page }) => page.copy.n)).toEqual([0, 0]);
        one.page.wire.hand({ at: [1, 2] });
        await vi.waitFor(() => {
          expect(other.page.hands.get("ada's")).toMatchObject({ at: [1, 2] });
        });
        one.page.draw([HOME]);
        expect(one.page.copy.mine).toEqual([]);

        await newerStarts(row, one, other);
        expect(await agreed(one, other)).toBe("Home: screen, 390 x 844");
      });

      it("lets go of it when a page comes, and that one keeps what it has drawn", async () => {
        const { id, pageA, pageB } = await together();
        const row = await newerDraws(id, inHome("Theirs"));
        // Ben's page has no line for a while. He draws on
        pageB.line.lead("http://127.0.0.1:1");
        pageB.line.cut();
        await vi.waitFor(() => {
          expect(pageB.page.isDone).toBe(false);
        });
        pageB.page.draw([inHome("Mine")]);
        pageB.page.draw([inHome("Next")]);
        pageB.line.lead(app.url);
        await hear(pageA, pageB);
        expect(pageB.page.copy.mine).toHaveLength(2);
        expect(textOf(pageB)).toContain("Next");

        await newerStarts(row, pageA, pageB);
        expect(boxesIn(await agreed(pageA, pageB))).toEqual(["Mine", "Next", "Theirs"]);
        expect([...pageA.page.said, ...pageB.page.said]).toEqual([]);
        // and one draws on, on both pages
        pageA.page.draw([inHome("Last")]);
        expect(await agreed(pageA, pageB)).toContain("Last");
      });

      it("sees that before it takes the first stroke after a rest, so the newer one gets them all", async () => {
        const { id, pageA, pageB } = await together();
        const row = await newerDraws(id, inHome("Theirs"));
        const names = ["Five", "Four", "One", "Six", "Three", "Two"];
        for (const name of names) pageA.page.draw([inHome(name)]);
        await hear(pageA, pageB);
        expect(pageA.page.copy.mine).toHaveLength(6);

        await newerStarts(row, pageA, pageB);
        expect(boxesIn(await agreed(pageA, pageB))).toEqual([...names, "Theirs"].sort());
        expect([...pageA.page.said, ...pageB.page.said]).toEqual([]);
      });

      it("and before it takes one that had to wait for its turn", async () => {
        const { id, ada, pageA } = await together();
        await atRest(id);
        const newer = await otherServer(id, { isNewer: true });
        const looks = vi.spyOn(testDb.board, "findUnique");
        await takeATurn(user(ada));
        pageA.page.draw([inHome("Mine")]);
        await vi.waitFor(() => {
          expect(looks).toHaveBeenCalled();
        });
        await newer.draw(inHome("Theirs"));
        const row = await rowOf(id);
        await hear(pageA);

        await newerStarts(row, pageA);
        expect(boxesIn(await agreed(pageA))).toEqual(["Mine", "Theirs"]);
      });

      it("lets go of it when it finds the other row, and says once what it hasn't stored", async () => {
        const warned = vi.spyOn(logger, "warn").mockReturnValue();
        const { id, ben, pageA, pageB } = await together();
        const newer = await elsewhere(id, { isNewer: true });
        // Both draw in the same moment: this one has taken a stroke, and the row doesn't have it yet
        pageA.page.draw([inHome("Lost")]);
        await agreed(pageA, pageB);
        await newer.draw(inHome("Theirs"));
        const row = await rowOf(id);
        await atRest(id);
        await hear(pageA, pageB);
        const lost = [expect.stringMatching(/^ada's:/u)];
        const once = [[expect.stringContaining("leaves it alone"), { board: id, lost }]];
        expect(logged(warned, "A newer server")).toEqual(once);

        // Whoever comes later hears it at once
        const late = await open(id, ben, "ben's phone");
        await hear(late);
        await newerStarts(row, pageA, pageB, late);
        expect(logged(warned, "A newer server")).toEqual(once);
        expect(boxesIn(await agreed(pageA, pageB, late))).toEqual(["Theirs"]);
        // Both have seen her stroke on the board, and hear that it's gone
        const wentBack = [expect.stringMatching(/went back/u)];
        expect([pageA, pageB, late].map(({ page }) => page.said)).toEqual([wentBack, wentBack, []]);
      });

      it("takes no stroke then, and never says that one can't be done", async () => {
        const { id, ada, cleo } = await together();
        const adas = await atBoard(id, ada, "ada's phone");
        await adas(inHome("Menu"));
        const row = await newerDraws(id, inHome("Theirs"));
        const late = await open(id, cleo, "cleo's");
        await hear(late);
        // It's an error and no answer. After an answer without a number, a page throws its stroke away
        const { call } = await app.connect(user(ada));
        await call.boardService.enter({ id, page: "ada's phone" });
        const sent: Sent = { id: "late", page: "ada's phone", at: 2, changes: [inHome("Late")] };
        const back: Change[] = [{ do: "remove", box: "Home.Menu" }];
        // As large as only one can be that takes another one back. This server doesn't know that one
        const large = Array.from({ length: 501 }, (_, k) => inHome(`Box ${String(k)}`));
        for (const one of [
          sent,
          { ...sent, changes: back, undoes: "ada's phone 1" },
          { ...sent, changes: large, undoes: "nothing" },
        ]) {
          await expect(call.boardService.stroke({ id, sent: one })).rejects.toMatchObject({
            code: "CONFLICT",
          });
        }
        await newerStarts(row);
      });

      it("says so to whoever has begun a thread, also when they may only look", async () => {
        const { id, cleo } = await together();
        const word = { id: "w", thread: "t", says: "Too small", on: ["Home"] };
        await app.as(user(cleo)).boardService.say({ id, word });
        await app.close();
        const newer = await otherServer(id, { isNewer: true });
        await newer.draw(inHome("Theirs"));
        await start();
        const done = app
          .as(user(cleo))
          .boardService.changeThread({ id, thread: "t", isDone: true });
        await expect(done).rejects.toMatchObject({ code: "CONFLICT" });
      });

      it("stores nothing about its threads, and takes no word there", async () => {
        const { id, ada, pageA } = await together(inHome("Menu"));
        const newer = await elsewhere(id, { isNewer: true });
        const say = (word: string) =>
          app.as(user(ada)).boardService.say({
            id,
            word: { id: word, thread: "t", says: word, on: ["Home.Menu"] },
          });
        await say("Too small");
        // The pin goes along here, and nobody has stored that yet
        pageA.page.draw([{ do: "rename", box: "Home.Menu", name: "List" }]);
        await agreed(pageA);
        await newer.draw(inHome("Theirs"));
        const row = await rowOf(id);
        await boards().at(id)?.look();
        await hear(pageA);

        await expect(say("Larger")).rejects.toMatchObject({ code: "CONFLICT" });
        const done = app.as(user(ada)).boardService.changeThread({ id, thread: "t", isDone: true });
        await expect(done).rejects.toMatchObject({ code: "CONFLICT" });
        await newerStarts(row);
        expect(await testPrisma.boardWord.count()).toBe(1);
        expect(await testPrisma.boardPin.findMany({ select: { n: true, on: true } })).toEqual([
          { n: 1, on: "Home.Menu" },
        ]);
      });
    });
  });
});

describe("an open board", () => {
  it("knows its own strokes in the row, when only the answer to a write got lost", async () => {
    await app.close();
    await start({ boards: { rest: 60_000, latest: 60_000 } });
    const { id, ada, pageA, pageB } = await together(inHome("Menu"));
    // the row has everything, but the server has never heard that
    await writeRow(id, await seedOf(id, ada));

    pageA.page.draw([{ do: "rename", box: "Home.Menu", name: "List" }, inHome("Menu")]);
    const drawn = await agreed(pageA, pageB);
    pageA.page.close();
    pageB.page.close();
    await vi.waitFor(async () => {
      expect(await drawingOf(id)).toBe(drawn);
    });
  });

  describe("that looks at its row before the first stroke after a rest", () => {
    beforeEach(async () => {
      await app.close();
      await start({ boards: { rest: 60_000, latest: 60_000 } });
    });

    it("does that once for all who draw in the same moment, and they keep their order", async () => {
      const { id, ada, ben } = await together();
      const board = await atRest(id);
      for (const [socketId, one] of [
        ["a", ada],
        ["b", ben],
        ["c", ben],
      ] as const) {
        board.enter(socketId, { socketId, who: { id: one, name: socketId }, canDraw: true });
      }
      const looks = vi.spyOn(testDb.board, "findUnique");
      const draw = async (page: string): Promise<number | undefined> => {
        await board.lookAfterRest();
        return board.draw(page, { id: page, page, at: 1, changes: [inHome(page)] }).n;
      };
      expect(await Promise.all(["c", "a", "b"].map(draw))).toEqual([2, 3, 4]);
      expect(looks).toHaveBeenCalledTimes(1);
      // As long as there's something to store, nobody has to look
      expect(await draw("b")).toBe(4);
      expect(looks).toHaveBeenCalledTimes(1);
    });

    it("draws first what comes in the same moment as a word about it", async () => {
      const { id, ada } = await together();
      const board = await atRest(id);
      board.enter("a", { socketId: "a", who: { id: ada, name: "Ada" }, canDraw: true });
      // The threads are there at once, so nothing else gives the stroke its time
      vi.spyOn(board.talk, "look").mockResolvedValue();
      const word = board.look().then(() => board.start().n);
      await board.lookAfterRest();
      board.draw("a", { id: "a", page: "a", at: 1, changes: [inHome("Menu")] });
      expect(await word).toBe(2);
    });

    it("loses nothing when the database doesn't answer that", async () => {
      const { id, pageA, pageB } = await together();
      await atRest(id);
      const looks = vi.spyOn(testDb.board, "findUnique");
      looks.mockRejectedValueOnce(new Error("The database is away"));
      pageA.page.draw([inHome("Mine")]);
      pageA.page.draw([inHome("Next")]);
      expect(boxesIn(await agreed(pageA, pageB))).toEqual(["Mine", "Next"]);
      expect(looks.mock.calls.length).toBeGreaterThan(1);
      expect([...pageA.page.said, ...pageB.page.said]).toEqual([]);
    });

    it("draws nothing twice when that takes longer than a page waits", async () => {
      const { id, ada, pageA } = await together();
      const board = await atRest(id);
      const { call } = await app.connect(user(ada));
      await call.boardService.enter({ id, page: "p" });
      const look = board.lookAfterRest.bind(board);
      let answers = (): void => undefined;
      const late = new Promise<void>((resolve) => {
        answers = resolve;
      });
      const looks = vi.spyOn(board, "lookAfterRest").mockImplementationOnce(async () => {
        await late;
        await look();
      });
      const sent: Sent = { id: "p 1", page: "p", at: 1, changes: [inHome("Mine")] };
      const first = call.boardService.stroke({ id, sent });
      await vi.waitFor(() => {
        expect(looks).toHaveBeenCalledTimes(1);
      });
      // Its page has given up, and sends it again
      expect(await call.boardService.stroke({ id, sent })).toMatchObject({ n: 2, wrong: [] });
      answers();
      expect(await first).toMatchObject({ n: 2, wrong: [] });
      expect(boxesIn(await agreed(pageA))).toEqual(["Mine"]);
    });
  });

  it("lets nobody pass who waits, also when it takes a while to ask again", async () => {
    const turns = createBoards(testDb);
    const drawn: { from: number; to: number }[] = [];
    const twentyMs = (): void => {
      const from = performance.now();
      while (performance.now() < from + 20) continue;
      drawn.push({ from, to: performance.now() });
    };
    const ask = async (): Promise<void> => {
      await new Promise((resolve) => {
        setTimeout(resolve, 15);
      });
    };
    const { signal } = new AbortController();
    const turn = () => turns.inTurn({ principal: agent("ada"), signal }, twentyMs, ask);
    await turn();
    await Promise.all([turn(), turn(), turn()]);
    const pauses = drawn.slice(1).map(({ from }, k) => from - (drawn[k]?.to ?? 0));
    // ten times as long as each of them took
    expect(pauses.map((pause) => pause >= 199)).toEqual([true, true, true]);
    await turns.close();
  });

  it("refuses what no drawing can have, and says why", async () => {
    const { id, ben, pageA, pageB } = await together();
    const { call, socket } = await app.connect(user(ben));
    await call.boardService.enter({ id, page: "crooked" });
    // The first two would get into the drawing, and no database would take it any more
    const crooked = [
      { do: "add", box: { name: "Nothing \u0000" } },
      { do: "add", box: { name: "Half a letter \ud83d" } },
      { do: "set", box: "Home", facts: { wide: "wide" } },
      { do: "add" },
      { do: "fly", box: "Home" },
      "Home",
    ];
    const why: string[] = [];
    for (const [k, change] of crooked.entries()) {
      const sent = { id: `s${String(k)}`, page: "crooked", at: 1, changes: [change] };
      const frame = { id: k + 1, s: "boardService", m: "stroke", i: { id, sent } };
      const reply = await emitWithAck<CallReply>(socket, "qd:call", frame);
      expect([change, reply]).toMatchObject([change, { ok: false, e: { code: "VALIDATION" } }]);
      why.push(reply.ok ? "" : reply.e.message);
    }
    expect(why).toEqual([
      "box.name must be a name of at most 120 letters",
      "box.name must be a name of at most 120 letters",
      "wide must be a number",
      "box must be an object",
      'unknown change "fly"',
      "change must be an object",
    ]);
    const hold = (hand: object): void => {
      socket.emit("qd:ch", ["boardService", "hand", { id, page: "crooked", hand }]);
    };
    hold({ at: [1, "2"] });
    await call.boardService.list({});

    pageB.page.draw([inHome("Menu")]);
    const drawn = await agreed(pageA, pageB);
    expect(drawn).toBe("Home: screen, 390 x 844\n  Menu");
    const seen = () => pageA.page.hands.get("crooked");
    expect([seen()?.does, seen()?.at]).toEqual(["looks", undefined]);
    // A newer page can say something that this server doesn't know. Nobody hears that, and all the rest
    hold({ at: [3, 4], does: "flies", is: "a".repeat(9_000) });
    await vi.waitFor(() => {
      expect(seen()).toEqual({ by: { id: ben, name: "Ben" }, page: "crooked", at: [3, 4] });
    });
    await restart(pageA.line, pageB.line);
    expect(await agreed(pageA, pageB)).toBe(drawn);
  });

  it("lets others go first when somebody's strokes keep the server busy", async () => {
    const { id, ada, ben, owner } = await shop();
    const [adas, bens] = [await atBoard(id, ada, "ada's"), await atBoard(id, ben, "ben's")];
    expect(await bens(HOME)).toEqual({ n: 1, wrong: [] });
    await takeATurn(user(ben));
    const second = bens(inHome("Second"));
    // Ada's stroke comes after that one, but Ben has to wait
    expect(await adas(inHome("Menu"))).toEqual({ n: 2, wrong: [] });
    expect(await second).toEqual({ n: 3, wrong: [] });

    // What waits is drawn only if he still may when it's his turn. The page asks for that by entering
    await takeATurn(user(ben));
    const turns = vi.spyOn(boards(), "inTurn");
    const last = expect(bens(inHome("Last"))).rejects.toMatchObject({ code: "CONFLICT" });
    await vi.waitFor(() => {
      expect(turns).toHaveBeenCalled();
    });
    await owner.setLevel({ id, userId: ben, level: "Read" });
    await last;
    await expect(bens(inHome("Last"))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("takes nothing more when it's full", async () => {
    const { id, ada, owner } = await shop();
    const drawing = `Home: screen, 390 x 844\n  Long: text "${"a".repeat(500_000)}"\n`;
    await testPrisma.board.update({ where: { id }, data: { drawing, n: 1 } });
    const draw = await atBoard(id, ada, "ada's");
    // quickdraw-ui knows how big a board can get, and lets one take something away
    expect(await draw(inHome("Menu"))).toEqual(isFull);
    expect(await draw({ do: "remove", box: "Home.Long" })).toEqual({ n: 2, wrong: [] });
    expect(await draw(inHome("Menu"))).toEqual({ n: 3, wrong: [] });

    // what stands beside the drawing counts as well, since anybody could fill the database with remarks
    const beside = JSON.stringify({
      beside: { notes: [{ id: "n", says: "a".repeat(500_000) }] },
    });
    const other = await owner.create({ title: "Remarks" });
    await testPrisma.board.update({ where: { id: other.id }, data: { beside } });
    const drawThere = await atBoard(other.id, ada, "ada's");
    expect(await drawThere(HOME)).toEqual(isFull);
  });

  it("can always be emptied, also when it's full", async () => {
    const { id, ada } = await shop();
    const notes = Array.from({ length: 52 }, (_, k) => ({ id: `n${String(k)}`, says: LONG }));
    const beside = JSON.stringify({ beside: { notes } });
    await testPrisma.board.update({ where: { id }, data: { beside, drawing: "Home\n", n: 1 } });
    const { call } = await app.connect(user(ada));
    await call.boardService.enter({ id, page: "p" });
    const draw = (name: string, more: Partial<Sent>) => {
      const sent: Sent = { id: name, page: "p", at: 1, changes: [], ...more };
      return call.boardService.stroke({ id, sent });
    };
    const says = (which: number, text: string | null) => ({
      beside: { notes: [{ id: `n${String(which)}`, says: text }] },
    });
    expect(await draw("a", { changes: [inHome("Menu")] })).toEqual(isFull);
    expect(await draw("b", says(52, "One more"))).toEqual(isFull);
    // It's still too large after each of these, but smaller than before
    expect(await draw("c", says(0, "short"))).toEqual({ n: 2, wrong: [] });
    expect(await draw("d", { changes: [{ do: "remove", box: "Home" }] })).toEqual({
      ...{ n: 3, wrong: [] },
    });
    // a stroke that arrives twice is answered twice
    expect(await draw("c", says(0, "short"))).toEqual({ n: 2, wrong: [] });
    expect(await draw("e", says(1, null))).toEqual({ n: 4, wrong: [] });
    expect(await draw("f", says(2, null))).toEqual({ n: 5, wrong: [] });
    expect(await draw("g", { changes: [HOME] })).toEqual({ n: 6, wrong: [] });
  });

  it("gets back with one undo all that went with a large page", async () => {
    const { id, ada, ben } = await shop();
    const names = Array.from({ length: 1_999 }, (_, k) => `Box ${String(k)}`);
    const boxes = names.map((name) => `  ${name}: button "Save", 120 wide, 40 high`);
    const arrows = names.map((name) => `Home.${name} -> Cart: opens`);
    const text = ["Cart: screen", "", "Home: screen", ...boxes, "", ...arrows, ""].join("\n");
    await writeRow(id, { n: 1, text, beside: {} });
    const pages = [await open(id, ada, "ada's"), await open(id, ben, "ben's")] as const;
    const before = await agreed(...pages);
    expect(before.match(/Cart: opens$/gmu)).toHaveLength(1_999);
    const [{ page }] = pages;
    page.draw([{ do: "remove", box: "Home" }]);
    expect(await agreed(...pages)).toBe("Cart: screen");
    // The page itself, and an arrow for each of its boxes: 2,000 changes with 300,000 letters
    page.undo();
    expect(await agreed(...pages)).toBe(before);
    expect(pages.flatMap((one) => one.page.said)).toEqual([]);
  });

  it("says that a stroke is too long, before a connection breaks off because of it", async () => {
    const { id, ben, pageA } = await together();
    const { wire, name } = pageA.page;
    const isGone = vi.fn();
    pageA.page.socket.on("disconnect", isGone);
    const notes = (many: number) => ({
      notes: Array.from({ length: many }, (_, k) => ({ id: String(k), says: LONG })),
    });
    const long = { id: "long", page: name, at: 1, changes: [], beside: notes(10) };
    const why = { wrong: [expect.stringMatching(/too much in one go.*100,000 letters/u)] };
    expect(await wire.send(long)).toEqual(why);
    const back = { ...long, undoes: "s", beside: notes(110) };
    expect(await wire.send(back)).toEqual({ wrong: [expect.stringMatching(/more than 1 MB/u)] });
    expect([wire.hasUnsent, isGone.mock.calls]).toEqual([false, []]);

    // A page that doesn't ask itself hears the same
    const { call } = await app.connect(user(ben));
    await call.boardService.enter({ id, page: "p" });
    const sent = { ...long, page: "p" };
    await expect(call.boardService.stroke({ id, sent })).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("counts a new name in all the remarks where it would stand", async () => {
    const { id, ada } = await shop();
    const names = "A B C D E F G H I J".split(" ");
    const on = names.join(".");
    const notes = Array.from({ length: 2_500 }, (_, k) => ({ id: String(k), says: "x", on }));
    const drawing = names.map((name, k) => `${"  ".repeat(k)}${name}\n`).join("");
    const beside = JSON.stringify({ beside: { notes } });
    await testPrisma.board.update({ where: { id }, data: { beside, drawing, n: 1 } });
    const draw = await atBoard(id, ada, "ada's");
    /** New names for all ten boxes, the innermost one first. */
    const renames = (letters: number): Change[] =>
      names
        .map((name, k): Change => {
          const box = names.slice(0, k + 1).join(".");
          return { do: "rename", box, name: name.repeat(letters) };
        })
        .reverse();
    // With 120 letters each, the remarks alone would have three million
    expect(await draw(...renames(120))).toEqual(isFull);
    expect(await draw(...renames(15))).toEqual({ n: 2, wrong: [] });
  });

  it("isn't full because of what its last strokes have moved", async () => {
    const { id, ada } = await shop();
    const deep = Array.from({ length: 12 }, (_, k) => `${"  ".repeat(k + 1)}${"n".repeat(60)}`);
    const boxes = Array.from({ length: 400 }, (_, k) => `${"  ".repeat(13)}Box ${String(k)}`);
    const drawing = ["Home 0: screen", ...deep, ...boxes, ""].join("\n");
    await testPrisma.board.update({ where: { id }, data: { drawing, n: 1 } });
    const draw = await atBoard(id, ada, "ada's");
    // The addresses of the 400 boxes have 325,000 letters, and each of these changes all of them
    for (let k = 0; k < 12; k += 1) {
      const [box, name] = [`Home ${String(k)}`, `Home ${String(k + 1)}`];
      expect(await draw({ do: "rename", box, name })).toEqual({ n: k + 2, wrong: [] });
    }
    await vi.waitFor(async () => {
      expect((await rowOf(id)).n).toBe(13);
    }, 8_000);
    // But the row says only of the page what it was called
    const stored = await readBoard(testDb, id);
    expect(stored?.moved?.map(({ moved }) => moved)).toEqual(
      Array.from({ length: 12 }, (_, k) => ({ [`Home ${String(k)}`]: `Home ${String(k + 1)}` })),
    );
    expect(stored?.since).toBe(1);
    expect(await draw({ do: "remove", box: "Home 12" })).toEqual({ n: 14, wrong: [] });
  });

  it("never has to wait with moving more, also when a lot was just moved", async () => {
    const { id, ada } = await shop();
    const deep = Array.from({ length: 12 }, (_, k) => `${"  ".repeat(k + 1)}${"n".repeat(60)}`);
    const boxes = Array.from({ length: 1_800 }, (_, k) => `${"  ".repeat(13)}Box ${String(k)}`);
    const drawing = ["Home 0: screen", ...deep, ...boxes, ""].join("\n");
    await testPrisma.board.update({ where: { id }, data: { drawing, n: 1 } });
    const draw = await atBoard(id, ada, "ada's");
    // The addresses of these boxes have 1.5 million letters
    for (let k = 0; k < 8; k += 1) {
      const [box, name] = [`Home ${String(k)}`, `Home ${String(k + 1)}`];
      expect(await draw({ do: "rename", box, name })).toEqual({ n: k + 2, wrong: [] });
    }
    expect(await draw({ do: "add", box: { name: "Shop" } })).toEqual({ n: 10, wrong: [] });
    expect(await draw({ do: "remove", box: "Home 8" })).toEqual({ n: 11, wrong: [] });
  });

  it("is let go when nobody has been there for a while, and read again", async () => {
    await app.close();
    await start({ boards: { open: 100 } });
    const { id, ada, pageA, pageB } = await together();
    pageA.page.close();
    pageB.page.close();
    await vi.waitFor(async () => {
      expect((await rowOf(id)).n).toBe(1);
    });
    await testPrisma.board.update({ where: { id }, data: { n: 2, drawing: "Elsewhere\n" } });
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    const again = await open(id, ada, "ada's");
    await vi.waitFor(() => {
      expect(textOf(again)).toBe("Elsewhere");
    });
  });
});

describe("who may do what on a board", () => {
  /** Hears a stream of the board, or says why not. */
  const hear = async (socket: ApiConnection, stream: string, scope: string): Promise<string> => {
    const reply = await emitWithAck<StreamSubscribeReply>(socket.socket, "qd:stream:sub", {
      s: "boardService",
      stream,
      scope,
    });
    return reply.ok ? "ok" : reply.e.code;
  };

  it("is what the row says, for every method", async () => {
    const { id, ada, ben, cleo, owner } = await shop();
    const [dan, admin] = [
      await createTestUser(),
      await createTestUser({ serviceAccess: { boardService: "Admin" } }),
    ];
    const mayDraw = ["owner", "editor", "admin", "agent", "key"] as const;
    const mayLook = [...mayDraw, "reader"] as const;
    const everybody = [...mayLook, "stranger", "moderator"] as const;
    const people = ["owner", "editor", "reader", "stranger", "admin", "moderator"] as const;
    const sent: Sent = { id: "s", page: "p", at: 0, changes: [] };
    /** What a method says that needs a page at the board, to whoever may call it. */
    const says = <Code extends string>(who: readonly (typeof everybody)[number][], code: Code) =>
      Object.fromEntries(who.map((name) => [name, code]));
    await describeAccessMatrix(app, {
      service: boardService,
      principals: {
        owner: user(ada),
        editor: user(ben),
        reader: user(cleo),
        stranger: user(dan.id),
        admin: user(admin.id),
        // a grant below Admin opens nobody's board
        moderator: { ...user(dan.id), serviceAccess: { boardService: "Moderate" } },
        agent: agent(ada),
        // an agent that came with a key for boards
        key: await withKey(ada),
      },
      cases: [
        { method: "get", input: { id }, allow: mayLook },
        { method: "list", input: {}, allow: everybody },
        { method: "create", input: { title: "Mine" }, allow: everybody },
        { method: "update", input: { id, title: "Shop 2" }, allow: mayDraw },
        { method: "enter", input: { id, page: "p" }, expect: says(mayLook, "VALIDATION") },
        { method: "stroke", input: { id, sent }, expect: says(mayDraw, "CONFLICT") },
        // these are for agents only
        { method: "make", input: { title: "Mine" }, allow: ["agent", "key"] },
        { method: "read", input: { id, agent: "a" }, allow: ["agent", "key"] },
        { method: "wait", input: { id, agent: "a" }, allow: ["agent", "key"] },
        {
          method: "change",
          input: { id, agent: "a", lines: "add Box" },
          allow: ["agent", "key"],
        },
        { method: "point", input: { id, agent: "a", box: "Box" }, allow: ["agent", "key"] },
        // of this one, that has drawn nothing yet
        { method: "undo", input: { id, agent: "none" }, allow: ["agent", "key"] },
        {
          method: "ask",
          // each of them has one question at a time
          input: ({ name }) => ({ id, agent: name, box: "Box", question: "This one?" }),
          allow: ["agent", "key"],
        },
        // the question that each of them has just asked
        {
          method: "answer",
          input: ({ name }) => ({ id, agent: name, answer: "Yes" }),
          allow: ["agent", "key"],
        },
        {
          method: "speak",
          input: { id, agent: "a", says: "Look at [Box]", in: "Review" },
          allow: ["agent", "key"],
        },
        // and these for people. Each of them begins a thread of their own
        {
          method: "say",
          input: ({ name }) => ({ id, word: { id: name, thread: name, says: "Hello" } }),
          allow: ["owner", "editor", "reader", "admin"],
        },
        {
          method: "words",
          input: { id, thread: "editor" },
          allow: ["owner", "editor", "reader", "admin"],
        },
        {
          method: "changeThread",
          input: { id, thread: "editor", title: "Hi" },
          allow: ["owner", "editor", "admin"],
        },
        {
          method: "changeThread",
          input: { id, thread: "reader", isDone: true },
          allow: ["owner", "editor", "reader", "admin"],
        },
        // and no agent makes itself another key
        { method: "keys", input: {}, allow: people },
        { method: "takeKeyBack", input: { key: "nobody's" }, allow: people },
        {
          method: "makeKey",
          input: { name: "My PC" },
          allow: people,
        },
        { method: "listShares", input: { id }, allow: mayLook },
        {
          method: "share",
          input: { id, userId: ben, level: "Moderate" },
          allow: ["owner", "admin"],
        },
        {
          method: "shareByName",
          input: { id, name: "Ben", level: "Moderate" },
          allow: ["owner", "admin"],
        },
        {
          method: "setLevel",
          input: { id, userId: cleo, level: "Read" },
          allow: ["owner", "admin"],
        },
        {
          method: "unshare",
          input: async () => {
            const { id: userId } = await createTestUser();
            await owner.share({ id, userId, level: "Read" });
            return { id, userId };
          },
          allow: ["owner", "admin"],
        },
        // whoever may look goes, but not the owner, and somebody without a place on the list can't
        {
          method: "leave",
          input: async ({ name }) => {
            const { id: mine } = await owner.create({ title: "Mine" });
            for (const userId of [ben, cleo])
              await owner.share({ id: mine, userId, level: "Read" });
            if (name === "admin") await owner.share({ id: mine, userId: admin.id, level: "Read" });
            return { id: mine };
          },
          expect: { owner: "CONFLICT", editor: "allow", reader: "allow", admin: "allow" },
        },
        // anybody knocks, wherever that is, but only over a socket
        { method: "knock", input: { id }, expect: says(people, "VALIDATION") },
        { method: "knock", input: { id: "nowhere" }, expect: says(people, "VALIDATION") },
        { method: "turnAway", input: { id, userId: dan.id }, allow: ["owner", "admin"] },
        {
          method: "delete",
          input: async () => ({ id: (await owner.create({ title: "Gone" })).id }),
          allow: ["owner", "admin"],
        },
        { method: "adminList", input: {}, allow: ["admin"] },
        { method: "adminGet", input: { id }, allow: ["admin"] },
        { method: "adminUpdate", input: { id, data: { title: "Shop" } }, allow: ["admin"] },
        { method: "adminMeta", input: {}, allow: ["admin"] },
        { method: "adminSubscribers", input: { id }, allow: ["admin"] },
        { method: "adminReemit", input: { id }, allow: ["admin"] },
        {
          method: "adminDelete",
          input: async () => ({ id: (await owner.create({ title: "Gone" })).id }),
          allow: ["admin"],
        },
      ],
    });
  });

  it("is the same for what one hears, and for what a hand does", async () => {
    const { id, ada, ben, cleo } = await shop();
    const [dan, admin] = [
      await createTestUser(),
      await createTestUser({ serviceAccess: { boardService: "Admin" } }),
    ];
    const watcher = await open(id, ada, "ada's");
    watcher.page.draw([HOME]);
    await agreed(watcher);
    const { hands, said } = watcher.page;

    const cases: [
      page: string,
      principal: AppPrincipal | null,
      may: "draw" | "look" | "nothing",
    ][] = [
      ["owner", user(ada), "draw"],
      ["editor", user(ben), "draw"],
      ["reader", user(cleo), "look"],
      ["stranger", user(dan.id), "nothing"],
      ["admin", user(admin.id), "draw"],
      ["agent", agent(ben), "draw"],
      ["agent of a reader", agent(cleo), "look"],
      ["nobody", null, "nothing"],
    ];
    for (const [page, principal, may] of cases) {
      const connection = await app.connect(principal);
      const { call, socket } = connection;
      const no = principal === null ? "UNAUTHENTICATED" : "FORBIDDEN";
      const heard = [];
      for (const stream of ["strokes", "hands", "threads"]) {
        heard.push(await hear(connection, stream, id));
      }
      const says = may === "nothing" ? no : "ok";
      expect([page, ...heard]).toEqual([page, says, says, says]);
      const entered = await call.boardService.enter({ id, page }).catch((error: unknown) => error);
      expect([page, entered]).toEqual([
        page,
        may === "nothing"
          ? expect.objectContaining({ code: no })
          : expect.objectContaining({ canDraw: may === "draw" }),
      ]);

      // Its hand types in a box: the others see that, or only where it points, or nothing
      const [box, name] = [`Home.${page}`, page];
      watcher.page.draw([inHome(name)]);
      await agreed(watcher);
      // Whoever follows somebody also sees on which box they point, and from which side they look
      const where = { at: [1, 2], on: box, turn: [28, 36] };
      const hand = { ...where, box, does: "types", words: "Cha" };
      socket.emit("qd:ch", ["boardService", "hand", { id, page, hand }]);
      // a socket's messages keep their order, so the hand has arrived when this is answered
      await call.boardService.list({}).catch(() => undefined);
      // and whatever it could hold, it holds now
      said.length = 0;
      watcher.page.draw([{ do: "remove", box }]);
      await agreed(watcher);
      const seen = hands.get(page);
      if (may === "draw") {
        expect(seen).toMatchObject(hand);
        expect(said).toEqual([expect.stringMatching(/ is typing in .+ right now$/)]);
      } else {
        const { at, on, turn, words } = seen ?? {};
        expect([page, { at, on, turn }]).toEqual([page, may === "look" ? where : {}]);
        expect(words).toBeUndefined();
        expect(said).toEqual([]);
      }
      connection.close();
      await vi.waitFor(() => {
        expect(hands.get(page)?.does).toBeUndefined();
      });
    }
  });

  it("ends at once for somebody the board isn't shared with any more", async () => {
    const { id, ben, owner, pageA, pageB } = await together(inHome("Title"));
    const heardBy = (socketId: string): number =>
      app.frames({ event: "qd:stream", socketId }).length;
    const { socket } = pageB.page;
    const { id: socketId = "" } = socket;
    pageB.page.wire.hand({ box: "Home.Title", does: "types" });
    await vi.waitFor(() => {
      expect(pageA.page.hands.get("ben's")?.does).toBe("types");
    });

    await owner.unshare({ id, userId: ben });
    // The streams end for Ben, and for the others he is gone, with what he held. His page
    // lets go of the other streams by itself once it has heard that one of them has ended
    await vi.waitFor(() => {
      expect(app.frames({ event: "qd:revoked", socketId })).not.toHaveLength(0);
      expect(pageB.page.refused?.code).toBe("FORBIDDEN");
      expect(pageA.page.hands.get("ben's")?.does).toBeUndefined();
    });
    const before = heardBy(socketId);
    pageA.page.draw([{ do: "remove", box: "Home.Title" }]);
    pageA.page.wire.hand({ at: [5, 5], does: "looks" });
    expect(await agreed(pageA)).toBe("Home: screen, 390 x 844");
    expect(pageA.page.said).toEqual([]);
    // A page that goes on all the same hears nothing of it, and nobody hears him
    const sent: Sent = { id: "s", page: "ben's", at: 1, changes: [inHome("Mine")] };
    socket.emit("qd:ch", ["boardService", "hand", { id, page: "ben's", hand: { at: [9, 9] } }]);
    const frame = { id: 1, s: "boardService", m: "stroke", i: { id, sent } };
    const reply = await emitWithAck<CallReply>(socket, "qd:call", frame);
    expect(reply).toMatchObject({ ok: false, e: { code: "FORBIDDEN" } });
    expect(heardBy(socketId)).toBe(before);
    expect(pageA.page.hands.get("ben's")?.at).toBeUndefined();
    expect(textOf(pageA)).toBe("Home: screen, 390 x 844");
  });

  it("changes at once with somebody's level", async () => {
    const { id, ben, owner, pageA, pageB } = await together(inHome("Title"));
    pageB.page.wire.hand({ box: "Home.Title", does: "carries" });
    await vi.waitFor(() => {
      expect(pageA.page.hands.get("ben's")?.does).toBe("carries");
    });
    await owner.setLevel({ id, userId: ben, level: "Read" });
    pageA.page.draw([{ do: "remove", box: "Home.Title" }]);
    // Ben still sees it, but holds and draws nothing any more, and his page knows that
    await vi.waitFor(() => {
      expect(textOf(pageB)).toBe("Home: screen, 390 x 844");
      expect(pageB.page.canDraw).toBe(false);
    });
    expect(pageA.page.said).toEqual([]);
    pageB.page.draw([inHome("Mine")]);
    expect(await agreed(pageA, pageB)).toBe("Home: screen, 390 x 844");
    expect(pageB.page.said).toHaveLength(1);

    await owner.setLevel({ id, userId: ben, level: "Moderate" });
    await vi.waitFor(() => {
      expect(pageB.page.canDraw).toBe(true);
    });
    pageB.page.draw([inHome("Mine")]);
    expect(await agreed(pageA, pageB)).toBe("Home: screen, 390 x 844\n  Mine");
    expect(pageB.page.said).toHaveLength(1);
  });

  it("is asked for again when the board has missed a change of somebody's level", async () => {
    const { id, cleo, pageA } = await together();
    const reader = await open(id, cleo, "cleo's");
    await agreed(pageA, reader);
    // as if the change and the page had crossed each other
    const acl = [{ userId: cleo, level: "Moderate" }];
    await testPrisma.board.update({ where: { id }, data: { acl } });
    reader.page.draw([inHome("Mine")]);
    expect(await agreed(pageA, reader)).toBe("Home: screen, 390 x 844\n  Mine");
    expect(reader.page.said).toEqual([]);
  });

  it("goes by the page: one that hasn't entered, or has somebody else's name, draws nothing", async () => {
    const { id, ada, ben } = await shop();
    const [first, second] = [await app.connect(user(ada)), await app.connect(user(ben))];
    const stroke = (page: string) => ({ id, sent: { id: "s1", page, at: 0, changes: [HOME] } });
    await expect(first.call.boardService.stroke(stroke("tab"))).rejects.toThrow(
      "This page has to enter the board on this connection first",
    );

    await first.call.boardService.enter({ id, page: "tab" });
    await expect(second.call.boardService.enter({ id, page: "tab" })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(second.call.boardService.stroke(stroke("tab"))).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(await first.call.boardService.stroke(stroke("tab"))).toEqual({ n: 1, wrong: [] });

    // one page for each connection: a second name takes the place of the first
    await second.call.boardService.enter({ id, page: "one" });
    await second.call.boardService.enter({ id, page: "two" });
    await expect(second.call.boardService.stroke(stroke("one"))).rejects.toThrow("has to enter");
    // and nobody moves the hand of somebody else's page
    for (const page of ["tab", "two"]) {
      const hand = { at: [page.length, 0], does: "draws" };
      second.socket.emit("qd:ch", ["boardService", "hand", { id, page, hand }]);
    }
    await second.call.boardService.list({});
    const { page: seen } = await open(id, ada, "seen");
    await vi.waitFor(() => {
      const does = Object.fromEntries([...seen.hands].map(([page, hand]) => [page, hand.does]));
      expect(does).toEqual({ tab: "looks", two: "draws" });
    });

    // the same page on a new connection: the old one is forgotten, and its end changes nothing
    const again = await app.connect(user(ada));
    await again.call.boardService.enter({ id, page: "tab" });
    await expect(first.call.boardService.stroke(stroke("tab"))).rejects.toMatchObject({
      code: "CONFLICT",
    });
    first.close();
    await vi.waitFor(() => {
      expect(app.server.io.sockets.sockets.has(first.socket.id ?? "")).toBe(false);
    });
    expect(await again.call.boardService.stroke(stroke("tab"))).toEqual({ n: 1, wrong: [] });
  });

  it("never sends a drawing with a board's row", async () => {
    const { id, ada, owner, pageA } = await together();
    const watcher = await app.connect(user(ada));
    expect(await subscribeEntity(watcher, "boardService", id)).toMatchObject({ ok: true });
    pageA.page.close();
    const { data } = await app.frames.waitFor({ event: "qd:e", socketId: watcher.socket.id });
    const said = JSON.stringify([data, await owner.get({ id }), await owner.list({})]);
    expect(said).toContain("Shop");
    // no number: an id or a time can have any of them
    for (const word of ["drawing", "beside", "screen"]) expect(said).not.toContain(word);
  });
});

describe("sharing a board by somebody's name", () => {
  it("finds them, also without their capital letters", async () => {
    const { id, ben, cleo, owner } = await shop();
    const { id: dan } = await createTestUser({ name: "Dan O'Neil_1" });
    const shares = async (name: string) =>
      (await owner.shareByName({ id, name, level: "Read" })).map(({ userId }) => userId);
    expect(await shares("dan o'neil_1")).toEqual([ben, cleo, dan]);
    expect((await app.as(user(dan)).boardService.get({ id })).title).toBe("Shop");
  });

  it("never changes somebody who is on it already", async () => {
    const { id, ben, owner } = await shop();
    const before = await owner.listShares({ id });
    for (const share of [
      () => owner.shareByName({ id, name: "Ben", level: "Read" }),
      () => owner.share({ id, userId: ben, level: "Admin" }),
    ]) {
      await expect(share()).rejects.toThrow("They are on this board already");
    }
    // at the same level it's no news
    await owner.shareByName({ id, name: "Ben", level: "Moderate" });
    expect(await owner.listShares({ id })).toEqual(before);
    await owner.setLevel({ id, userId: ben, level: "Read" });
    expect(await owner.listShares({ id })).toContainEqual({ userId: ben, level: "Read" });
  });

  it("finds nobody else than they mean", async () => {
    const { id, owner, ben, cleo } = await shop();
    const [one, two, dan] = [
      await createTestUser({ name: "Eva" }),
      await createTestUser({ name: "EVA" }),
      await createTestUser({ name: "Dan" }),
    ];
    const finds = async (who: { name?: string; email?: string }) => {
      const before = await owner.listShares({ id });
      try {
        const after = await owner.shareByName({ id, ...who, level: "Read" });
        return after.slice(before.length).map(({ userId }) => userId);
      } catch (error) {
        return codeOf(error);
      }
    };
    // these are no patterns, and no address tells whether somebody is here
    for (const name of ["D%", "D_n", "%", String.raw`D\an`, " Dan"]) {
      expect([name, await finds({ name })]).toEqual([name, "NOT_FOUND"]);
    }
    expect(await finds({ email: dan.email })).toBe("NOT_FOUND");
    // it could be either of the two, unless somebody writes it as they do
    expect(await finds({ name: "eva" })).toBe("NOT_FOUND");
    expect(await finds({ name: "EVA" })).toEqual([two.id]);
    expect(await finds({ name: "Eva" })).toEqual([one.id]);
    expect((await owner.listShares({ id })).slice(0, 2).map(({ userId }) => userId)).toEqual([
      ben,
      cleo,
    ]);
  });

  it("tells them when it's their own", async () => {
    const { id, ada, cleo, owner } = await shop();
    await expect(owner.shareByName({ id, name: "ada", level: "Read" })).rejects.toThrow(
      "That's you",
    );
    // also somebody who may share it, and would lose that
    await owner.setLevel({ id, userId: cleo, level: "Admin" });
    const other = app.as(user(cleo)).boardService;
    await expect(other.shareByName({ id, name: "Cleo", level: "Read" })).rejects.toThrow(
      "That's you",
    );
    // and the board stays its owner's
    const code = await other.shareByName({ id, name: "Ada", level: "Read" }).catch(codeOf);
    expect(code).toBe("CONFLICT");
    expect((await owner.get({ id })).ownerId).toBe(ada);
  });
});

describe("leaving a board", () => {
  it("is as if somebody had been taken off, and they can come back", async () => {
    const { id, ben, cleo, owner, pageA, pageB } = await together();
    const watcher = await app.connect(user(ben));
    await subscribeEntity(watcher, "boardService", id);
    expect(await app.as(user(ben)).boardService.leave({ id })).toEqual({});
    await vi.waitFor(() => {
      expect(pageB.page.refused?.code).toBe("FORBIDDEN");
      // whoever stays sees that his hand has gone
      expect(pageA.page.hands.get("ben's")?.does).toBeUndefined();
    });
    await app.frames.waitFor({ event: "qd:revoked", socketId: watcher.socket.id });
    expect((await owner.listShares({ id })).map(({ userId }) => userId)).toEqual([cleo]);
    await expect(app.as(user(ben)).boardService.get({ id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await owner.shareByName({ id, name: "Ben", level: "Read" });
    expect((await app.as(user(ben)).boardService.get({ id })).title).toBe("Shop");
  });

  it("isn't for its owner, nor for an administrator who has no place on it", async () => {
    const { id, owner } = await shop();
    const admin = await createTestUser({ serviceAccess: { boardService: "Admin" } });
    await expect(owner.leave({ id })).rejects.toThrow("It's yours. You can only delete it");
    await expect(app.as(user(admin.id)).boardService.leave({ id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await owner.listShares({ id })).toHaveLength(2);
  });
});

describe("a board that goes", () => {
  it("goes for whoever is at it, and leaves nothing behind", async () => {
    const { id, owner, pageA, pageB } = await together();
    await owner.delete({ id });
    // Each page lets go of its other streams by itself once it has heard that one of them has
    // ended. So how many of them the server still has to end depends on who is quicker
    await vi.waitFor(() => {
      for (const { page } of [pageA, pageB]) {
        const { id: socketId = "" } = page.socket;
        expect(app.frames({ event: "qd:revoked", socketId })).not.toHaveLength(0);
        expect(page.refused?.code).toBe("FORBIDDEN");
      }
    });
    pageA.page.close();
    pageB.page.close();
    await app.close();
    expect(await testPrisma.board.count()).toBe(0);
    await start();
  });

  it("goes with its owner", async () => {
    const { id, ada, ben } = await shop();
    await app.as(user(ben)).boardService.create({ title: "Ben's" });
    const admin = await createTestUser({ serviceAccess: { userService: "Admin" } });
    const watcher = await app.connect(user(ben));
    await subscribeEntity(watcher, "boardService", id);
    await app.as(user(admin.id)).userService.adminDelete({ id: ada });
    const gone = await app.frames.waitFor({ event: "qd:e", socketId: watcher.socket.id });
    expect(gone.data).toMatchObject({ s: "boardService", id });
    expect(await testPrisma.board.findMany({ select: { title: true } })).toEqual([
      { title: "Ben's" },
    ]);
  });
});

describe("what a board costs", () => {
  it("asks the database once for a stroke, and never for a hand", async () => {
    await app.close();
    await start({ boards: { rest: 60_000, latest: 60_000 } });
    const { id, ada, ben } = await shop();
    const [one, two] = [await app.connect(user(ada)), await app.connect(user(ben))];
    for (const [connection, page] of [
      [one, "a"],
      [two, "b"],
    ] as const) {
      await hearAll(connection, id);
      await connection.call.boardService.enter({ id, page });
    }
    let n = 0;
    const stroke = async (change: Change, by = one, page = "a"): Promise<void> => {
      const sent = { id: `s${String(n)}`, page, at: n, changes: [change] };
      n = (await by.call.boardService.stroke({ id, sent })).n ?? n;
      await app.frames.waitFor({
        ...streamFrames(boardContract, "strokes", (item) => "changes" in item && item.n === n),
        socketId: two.socket.id,
      });
    };
    await stroke(HOME);
    await expectBudget(() => stroke(inHome("Menu")), { name: "a stroke that two hear" });
    await atRest(id);
    // Ben's: whoever has just drawn can have to wait, and then the server looks once more
    await expectBudget(() => stroke(inHome("Foot"), two, "b"), {
      name: "the first stroke after a rest",
    });

    const hand = { at: [12, 34], box: "Home.Menu", does: "carries" };
    await expectBudget(
      async () => {
        one.socket.emit("qd:ch", ["boardService", "hand", { id, page: "a", hand }]);
        await app.frames.waitFor({
          ...streamFrames(boardContract, "hands", (item) => item.does === "carries"),
          socketId: two.socket.id,
        });
      },
      { name: "a hand that two see" },
    );
  });

  it("asks it before an agent waits and after that, and never in between", async () => {
    await app.close();
    await start({ boards: { wait: 300 } });
    const { id, ada } = await shop();
    const { wait } = app.as(agent(ada)).boardService;
    const { at } = await wait({ id, agent: "a" });
    await expectBudget(() => wait({ id, agent: "a", at }), { name: "a wait for nothing" });
  });

  async function hearAll(connection: ApiConnection, scope: string): Promise<void> {
    for (const stream of ["strokes", "hands"]) {
      await emitWithAck(connection.socket, "qd:stream:sub", { s: "boardService", stream, scope });
    }
  }
});
