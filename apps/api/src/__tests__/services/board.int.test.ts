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
import { BoardPage } from "../utils/board-page.js";
import { takeATurn } from "../utils/board-turn.js";
import { Line } from "../utils/line.js";
import { withoutTable } from "../utils/table-away.js";

vi.setConfig({ testTimeout: 20_000 });

const HOME: Change = { do: "add", box: { name: "Home", kind: "screen", wide: 390, high: 844 } };
const FULL = "This board is full. Take something away first, or begin a new one.";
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

/** Writes a board to its row, past the server. */
async function writeRow(id: string, { n, text, ...others }: Start): Promise<void> {
  const data = { n, drawing: text, beside: JSON.stringify(others) };
  await testPrisma.board.update({ where: { id }, data });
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

  describe("during a deploy, when another server has the board open too", () => {
    beforeEach(async () => {
      await app.close();
      await start({ boards: { rest: 300 } });
    });

    /** What the other server has, from the row, and stores there. */
    async function elsewhere(id: string) {
      await vi.waitFor(async () => {
        expect((await rowOf(id)).n).toBeGreaterThan(0);
      }, 3_000);
      const room = new Room(await readBoard(testDb, id));
      const draw = async (...changes: Change[]): Promise<void> => {
        const sent: Sent = { id: `there ${String(room.n)}`, page: "there", at: room.n, changes };
        expect(room.take(sent, { id: "dan", name: "Dan" }).wrong).toEqual([]);
        await writeRow(id, room.start());
      };
      return { room, draw };
    }
    /** This server has stored as well, and everybody has what is in the row. */
    async function settled(id: string, ...pages: Opened[]): Promise<string> {
      await vi.waitFor(async () => {
        const { drawing, beside } = await rowOf(id);
        expect(pages.map(textOf)).toEqual(pages.map(() => drawing.trim()));
        // the remark that is drawn here each time
        expect(beside).toContain("here");
      }, 5_000);
      return agreed(...pages);
    }

    it("and both have drawn on it", async () => {
      const { id, pageA, pageB } = await together();
      const other = await elsewhere(id);
      await other.draw(inHome("Theirs"));
      pageB.page.draw([inHome("Ours")], { notes: [{ id: "n", says: "here", on: "Home.Ours" }] });
      const text = await settled(id, pageA, pageB);
      expect(boxesIn(text)).toEqual(["Ours", "Theirs"]);
    });

    it("and both have drawn a box with the same name", async () => {
      const { id, pageA, pageB } = await together();
      const other = await elsewhere(id);
      await other.draw({ do: "add", into: "Home", box: { name: "Box", wide: 200 } });
      pageB.page.draw([{ do: "add", into: "Home", box: { name: "Box", wide: 120 } }]);
      pageB.page.draw([{ do: "add", into: "Home.Box", box: { name: "Save" } }], {
        notes: [{ id: "n", says: "here", on: "Home.Box.Save" }],
      });
      await agreed(pageA, pageB);
      // what goes into ours doesn't land in theirs, and the remark goes along
      expect(await settled(id, pageA, pageB)).toBe(
        "Home: screen, 390 x 844\n  Box: 200 wide\n  Box 2: 120 wide\n    Save",
      );
      expect(pageA.page.copy.notes.get("n")?.on).toBe("Home.Box 2.Save");
    });

    it("and one was drawn into that has another name there", async () => {
      const { id, pageA, pageB } = await together(inHome("Menu"), inHome("Foot"));
      const other = await elsewhere(id);
      await other.draw({ do: "rename", box: "Home.Menu", name: "List" });
      await other.draw({ do: "move", box: "Home.List", into: "Home.Foot" });
      pageB.page.draw([{ do: "add", into: "Home.Menu", box: { name: "Save" } }], {
        notes: [{ id: "n", says: "here", on: "Home.Menu" }],
      });
      await agreed(pageA, pageB);
      expect(await settled(id, pageA, pageB)).toBe(
        "Home: screen, 390 x 844\n  Foot\n    List\n      Save",
      );
      expect(pageA.page.copy.notes.get("n")?.on).toBe("Home.Foot.List");
    });

    it("and that one knows more of this one's strokes than this one thinks", async () => {
      const { id, ada, pageA, pageB } = await together(inHome("Menu"));
      const draw = await atBoard(id, ada, "ada's phone");
      const names = Array.from({ length: 60 }, (_, k) => `Box ${String(k + 1)}`);
      for (const name of names) await draw(inHome(name));
      await draw({ do: "rename", box: "Home.Menu", name: "List" }, inHome("Menu"));
      // a write has reached the database, and only its answer got lost
      await writeRow(id, await seedOf(id, ada));
      const other = await elsewhere(id);
      await other.draw(inHome("Theirs"));
      // so this is the new Menu, and not the one that was renamed
      pageB.page.draw([{ do: "add", into: "Home.Menu", box: { name: "Save" } }], {
        notes: [{ id: "n", says: "here" }],
      });
      const text = await settled(id, pageA, pageB);
      expect(boxesIn(text)).toEqual([...names, "List", "Menu", "Save", "Theirs"].sort());
      expect(text).toContain("  Menu\n    Save");
    });

    it("and what can't be done again is in the log", async () => {
      const warned = vi.spyOn(logger, "warn").mockReturnValue(logger);
      const { id, pageA, pageB } = await together(inHome("Menu"));
      const other = await elsewhere(id);
      await other.draw({ do: "remove", box: "Home.Menu" });
      pageB.page.draw([inHome("Foot"), { do: "add", into: "Home.Menu", box: { name: "Save" } }], {
        notes: [{ id: "n", says: "here" }],
      });
      await agreed(pageA, pageB);
      expect(await settled(id, pageA, pageB)).toBe("Home: screen, 390 x 844\n  Foot");
      expect(warned.mock.calls).toContainEqual([
        "A stroke got lost between two servers",
        expect.objectContaining({ board: id, why: ['no box is called "Home.Menu"'] }),
      ]);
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
    for (const hand of [{ at: [1, "2"] }, { at: [3, 4], does: "flies" }, { at: [5, 6], is: 1 }]) {
      socket.emit("qd:ch", ["boardService", "hand", { id, page: "crooked", hand }]);
    }
    await call.boardService.list({});

    pageB.page.draw([inHome("Menu")]);
    const drawn = await agreed(pageA, pageB);
    expect(drawn).toBe("Home: screen, 390 x 844\n  Menu");
    expect(pageA.page.hands.get("crooked")).toMatchObject({ does: "looks" });
    expect(pageA.page.hands.get("crooked")?.at).toBeUndefined();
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
    // quickdraw-ui knows how big a drawing can get, and lets one take something away
    expect(await draw(inHome("Menu"))).toEqual({ wrong: [expect.stringMatching(/500,000/)] });
    expect(await draw({ do: "remove", box: "Home.Long" })).toEqual({ n: 2, wrong: [] });
    expect(await draw(inHome("Menu"))).toEqual({ n: 3, wrong: [] });

    // the rest has a limit too, since anybody could fill the database with remarks
    const beside = JSON.stringify({
      beside: { notes: [{ id: "n", says: "a".repeat(2_000_000) }] },
    });
    const other = await owner.create({ title: "Remarks" });
    await testPrisma.board.update({ where: { id: other.id }, data: { beside } });
    const drawThere = await atBoard(other.id, ada, "ada's");
    expect(await drawThere(HOME)).toEqual({ wrong: [FULL] });
  });

  it("can always be emptied, also when it's full", async () => {
    const { id, ada } = await shop();
    const notes = Array.from({ length: 200 }, (_, k) => ({ id: `n${String(k)}`, says: LONG }));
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
    expect(await draw("a", { changes: [inHome("Menu")] })).toEqual({ wrong: [FULL] });
    expect(await draw("b", says(200, "One more"))).toEqual({ wrong: [FULL] });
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

  it("isn't full because of what its last strokes have moved", async () => {
    const { id, ada } = await shop();
    const deep = Array.from({ length: 12 }, (_, k) => `${"  ".repeat(k + 1)}${"n".repeat(60)}`);
    const boxes = Array.from({ length: 400 }, (_, k) => `${"  ".repeat(13)}Box ${String(k)}`);
    const drawing = ["Home 0: screen", ...deep, ...boxes, ""].join("\n");
    await testPrisma.board.update({ where: { id }, data: { drawing, n: 1 } });
    const draw = await atBoard(id, ada, "ada's");
    // Each of these says of 400 boxes where they were and where they are: 600,000 letters
    for (let k = 0; k < 12; k += 1) {
      const [box, name] = [`Home ${String(k)}`, `Home ${String(k + 1)}`];
      expect(await draw({ do: "rename", box, name })).toEqual({ n: k + 2, wrong: [] });
    }
    await vi.waitFor(async () => {
      expect((await rowOf(id)).n).toBe(13);
    }, 8_000);
    const row = await rowOf(id);
    expect(row.drawing.length + row.beside.length).toBeLessThan(2_001_000);
    const stored = await readBoard(testDb, id);
    expect(stored?.moved?.at(-1)?.n).toBe(13);
    expect(stored?.since).toBeGreaterThan(5);
    expect(await draw({ do: "remove", box: "Home 12" })).toEqual({ n: 14, wrong: [] });
  });

  it("lets go of its last strokes when they take too much memory, and nobody at it loses anything", async () => {
    await app.close();
    await start({ boards: { room: 4_000_000, rest: 20 } });
    const boxes = Array.from({ length: 300 }, (_, k) => inHome(`Box ${String(k)}`));
    const { id, pageA, pageB } = await together(...boxes);
    const { weight: before = 0 } = boards().at(id) ?? {};
    pageB.page.wire.hand({ box: "Home.Box 7", does: "types" });
    for (let k = 1; k <= 25; k += 1) {
      pageA.page.draw([{ do: "set", box: "Home", facts: { wide: 390 + k } }]);
      await agreed(pageA, pageB);
    }
    expect(boards().at(id)?.weight).toBeLessThan(before + 1_200_000);
    // What somebody has in hand is still theirs, and a page takes back what it has drawn before that
    pageA.page.draw([{ do: "remove", box: "Home.Box 7" }]);
    await vi.waitFor(() => {
      expect(pageA.page.said).toEqual(["Ben is typing in Box 7 right now"]);
    });
    await agreed(pageA, pageB);
    for (let k = 0; k < 5; k += 1) pageA.page.undo();
    expect(await agreed(pageA, pageB)).toMatch(/^Home: screen, 410 x 844\n {2}Box 0\n/u);
    expect(pageB.page.said).toEqual([]);
  });

  it("draws a stroke only once that comes again after the board has let go of it", async () => {
    const { id, ada, ben } = await shop();
    const [adas, bens] = [await app.connect(user(ada)), await app.connect(user(ben))];
    await adas.call.boardService.enter({ id, page: "ada's" });
    await bens.call.boardService.enter({ id, page: "ben's" });
    const first: Sent = { id: "first", page: "ada's", at: 0, changes: [HOME] };
    expect(await adas.call.boardService.stroke({ id, sent: first })).toEqual({ n: 1, wrong: [] });
    // Its answer got lost, and others go on drawing meanwhile
    for (let k = 1; k <= 60; k += 1) {
      const change: Change = { do: "set", box: "Home", facts: { wide: k } };
      const sent: Sent = { id: `b${String(k)}`, page: "ben's", at: k, changes: [change] };
      await bens.call.boardService.stroke({ id, sent });
      if (k % 30 === 0) await boards().at(id)?.lighten();
    }
    expect(await adas.call.boardService.stroke({ id, sent: first })).toEqual({ n: 1, wrong: [] });
    expect(boards().at(id)?.start()).toMatchObject({ n: 61, text: "Home: screen, 60 x 844\n" });
  });

  it("takes the stroke of a page that is behind, also when it's full and begins anew", async () => {
    const { id, ada, ben } = await shop();
    const notes = Array.from({ length: 200 }, (_, k) => ({ id: `n${String(k)}`, says: LONG }));
    const beside = JSON.stringify({ beside: { notes } });
    await testPrisma.board.update({ where: { id }, data: { beside, drawing: "Home\n", n: 1 } });
    const [adas, bens] = [await atBoard(id, ada, "ada's"), await atBoard(id, ben, "ben's")];
    expect(await adas({ do: "rename", box: "Home", name: "Shop" })).toEqual({ n: 2, wrong: [] });
    await boards().at(id)?.lighten();
    // Ben's page hasn't heard yet what the box is called now
    expect(await bens({ do: "remove", box: "Home" })).toEqual({ n: 3, wrong: [] });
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

describe("the open boards of a server", () => {
  /** As many boards as these people have, each with its own. */
  const boardsOf = async (...owners: string[]): Promise<string[]> => {
    const made: string[] = [];
    for (const ownerId of owners) {
      const data = { title: "Shop", ownerId, acl: [] };
      made.push((await testPrisma.board.create({ data })).id);
    }
    return made;
  };
  const comes = async (id = "", userId = "", page = id) => {
    const connection = await app.connect(user(userId));
    const { boardService: at } = connection.call;
    await at.enter({ id, page });
    const sent: Sent = { id: page, page, at: 0, changes: [HOME] };
    return {
      close: () => {
        connection.close();
      },
      draws: () => at.stroke({ id, sent }),
    };
  };
  const isOpen = (ids: readonly string[]): boolean[] =>
    ids.map((id) => boards().at(id) !== undefined);
  /** Whoever comes to a board for which there's no room hears why. */
  const isRefused = async (id: string | undefined, userId: string, why: RegExp): Promise<void> => {
    const coming = comes(id, userId);
    await expect(coming).rejects.toMatchObject({ code: "RATE_LIMITED" });
    await expect(coming).rejects.toThrow(why);
  };

  it("have room for some of each person, who then has to leave one", async () => {
    await app.close();
    // an empty one takes 200,000 bytes, and a person has a quarter of the room
    await start({ boards: { room: 2_000_000, spare: 50 } });
    const { ada, ben } = await shop();
    const ids = await boardsOf(ada, ada, ada, ben);
    const first = await comes(ids[0], ada);
    await first.draws();
    await comes(ids[1], ada);
    await isRefused(ids[2], ada, /^The boards that you have/u);
    // that's nothing to anybody else
    await comes(ids[3], ben);
    expect(isOpen(ids)).toEqual([true, true, false, true]);

    first.close();
    await vi.waitFor(() => comes(ids[2], ada), 3_000);
    expect(isOpen(ids)).toEqual([false, true, true, true]);
    // it's written down, and there again for whoever comes back
    expect(await drawingOf(ids[0] ?? "")).toBe("Home: screen, 390 x 844");
  });

  it("make room for another one: the one goes that nobody has touched for longest", async () => {
    await app.close();
    await start({ boards: { room: 700_000, spare: 50 } });
    const { ada, ben, cleo } = await shop();
    const { id: dan } = await createTestUser({ name: "Dan" });
    const ids = await boardsOf(ada, ben, cleo, dan);
    const [adas, bens, cleos] = [
      await comes(ids[0], ada),
      await comes(ids[1], ben),
      await comes(ids[2], cleo),
    ];
    // all of them are in use
    await isRefused(ids[3], dan, /^So many boards are open/u);
    expect(isOpen(ids)).toEqual([true, true, true, false]);
    bens.close();
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    cleos.close();
    await vi.waitFor(() => comes(ids[3], dan), 3_000);
    expect(isOpen(ids)).toEqual([true, false, true, true]);
    adas.close();
  });

  it("don't wait for a page that was left open, and it goes on when somebody comes back to it", async () => {
    await app.close();
    await start({ boards: { room: 300_000, open: 2_000, rest: 20 } });
    const { id, ada, ben } = await shop();
    const left = await open(id, ada, "ada's");
    left.page.draw([HOME]);
    await agreed(left);
    const [other = ""] = await boardsOf(ben);
    await isRefused(other, ben, /^So many boards are open/u);
    const there = await vi.waitFor(() => comes(other, ben), 8_000);
    expect(isOpen([id, other])).toEqual([false, true]);

    there.close();
    await vi.waitFor(() => {
      expect(isOpen([other])).toEqual([false]);
    }, 8_000);
    left.page.draw([inHome("Menu")]);
    expect(await agreed(left)).toBe("Home: screen, 390 x 844\n  Menu");
    await vi.waitFor(async () => {
      expect(await drawingOf(id)).toBe("Home: screen, 390 x 844\n  Menu");
    });
    expect(left.page.said).toEqual([]);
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
        key: { userId: ada, kind: "board-agent", serviceAccess: {} },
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
      const hand = { at: [1, 2], box, does: "types", words: "Cha" };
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
        expect([page, seen?.at]).toEqual([page, may === "look" ? [1, 2] : undefined]);
        expect(seen?.words).toBeUndefined();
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
    await vi.waitFor(() => {
      expect(app.frames({ event: "qd:revoked" }).length).toBeGreaterThanOrEqual(4);
    });
    await vi.waitFor(() => {
      for (const { page } of [pageA, pageB]) expect(page.refused?.code).toBe("FORBIDDEN");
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
    const stroke = async (change: Change): Promise<void> => {
      const sent = { id: `s${String(n)}`, page: "a", at: n, changes: [change] };
      n = (await one.call.boardService.stroke({ id, sent })).n ?? n;
      await app.frames.waitFor({
        ...streamFrames(boardContract, "strokes", (item) => item.n === n),
        socketId: two.socket.id,
      });
    };
    await stroke(HOME);
    await expectBudget(() => stroke(inHome("Menu")), { name: "a stroke that two hear" });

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
