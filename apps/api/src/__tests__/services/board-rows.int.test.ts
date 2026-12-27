// An agent that says where pages stand on a board, and takes back what it has
// drawn, beside the pages of people. How its key and its tools work is in
// `board-agent.int.test.ts`.

import { type Change, writeText } from "@fitzzero/quickdraw-ui/bones";
import { rowsOf, sayRows } from "@fitzzero/quickdraw-ui/board";
import { testPrisma } from "@project/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sizeOf } from "../../services/board/fits.js";
import { boards } from "../../services/board/rooms.js";
import { createTestUser } from "../factories/user-factory.js";
import { agent, startTestApp, user, type ApiTestApp } from "../utils/app.js";
import { BoardPage } from "../utils/board-page.js";

vi.setConfig({ testTimeout: 20_000 });

let app: ApiTestApp;
const pages: BoardPage[] = [];

beforeEach(async () => {
  app = await startTestApp();
});
afterEach(async () => {
  for (const page of pages.splice(0)) page.close();
  await app.close();
});

/** One session of an agent. It remembers what it has seen, as the MCP server does for it. */
function agentAt(id: string, userId: string, name = "a") {
  const { boardService } = app.as(agent(userId));
  let seen: string | undefined;
  const visit = () => ({ id, agent: name, ...(seen !== undefined && { at: seen }) });
  const hears = async (answer: Promise<{ at: string; says: string }>): Promise<string> => {
    const { at, says } = await answer;
    seen = at;
    return says;
  };
  return {
    reads: () => hears(boardService.read(visit())),
    readsPage: (page: string) => hears(boardService.read({ ...visit(), page })),
    draws: (...lines: string[]) =>
      hears(boardService.change({ ...visit(), lines: lines.join("\n") })),
    undoes: () => hears(boardService.undo(visit())),
    asks: (box: string, question: string) => hears(boardService.ask({ ...visit(), box, question })),
    answers: (answer: string) => hears(boardService.answer({ ...visit(), answer })),
  };
}

/** Ada's board, with a page of Ben's who may draw there, and an agent of Ada's. */
async function shop() {
  const [ada, ben] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const acl = [{ userId: ben.id, level: "Moderate" }];
  const { id } = await testPrisma.board.create({ data: { title: "Shop", ownerId: ada.id, acl } });
  const page = new BoardPage(app.url, id, "ben's", { principal: user(ben.id) });
  pages.push(page);
  /** Ben's page once it has everything that the server has, and the other way round. */
  const bens = async (): Promise<BoardPage> => {
    await vi.waitFor(() => {
      expect(page.isDone).toBe(true);
      expect(page.copy.n).toBe(boards().at(id)?.start().n);
    }, 3_000);
    return page;
  };
  /** Ben draws. */
  const draws = async (...drawn: Parameters<BoardPage["draw"]>): Promise<void> => {
    (await bens()).draw(...drawn);
    await bens();
  };
  await bens();
  return { id, ada: ada.id, bens, draws, claude: agentAt(id, ada.id) };
}

const textOf = ({ copy }: BoardPage): string => writeText(copy.shown).trim();

/** The rows that a person sees on their page. */
const rowsAt = ({ copy }: BoardPage): string[] =>
  sayRows(
    rowsOf({
      tree: copy.shown,
      places: copy.places,
      notes: copy.notes,
      sizeOf,
    }),
  ).split("\n");

/** Which pages lie on each other there, or have no place yet. */
function pilesAt({ copy }: BoardPage): string[] {
  const all = copy.shown.boxes.map(({ name }) => {
    const [x, y] = copy.places.get(name) ?? [Number.NaN, Number.NaN];
    return { name, x, y, ...sizeOf(name, copy.shown) };
  });
  return all.flatMap((one, k) =>
    all.slice(k + 1).flatMap((other) => {
      const isBeside = one.x + one.wide <= other.x || other.x + other.wide <= one.x;
      const isBelow = one.y + one.high <= other.y || other.y + other.high <= one.y;
      return isBeside || isBelow ? [] : [`${one.name} and ${other.name}`];
    }),
  );
}

const screens = (...names: string[]): string[] =>
  names.map((name) => `add ${name}: screen, 390 x 844`);
const PAGE = {
  do: "add",
  box: { name: "Help", kind: "screen", wide: 390, high: 844 },
} satisfies Change;

describe("where pages stand", () => {
  it("six new pages come in two rows with one call, and one undo takes back all of it", async () => {
    const { bens, claude } = await shop();
    const says = await claude.draws(
      'line up "0 Later": Landing, Cart',
      "add Landing: screen, 1280 x 800",
      ...screens("Landing phone", "Sign in"),
      'line up "1 Start": Landing, Landing phone, Sign in',
      "add Your chats: screen, 1280 x 800",
      "add One chat: screen, 1280 x 800",
      ...screens("One chat phone"),
      'add Landing.Enter: button "Enter"',
      "add Landing.Enter -> Sign in: opens",
      'line up "2 Chats": Your chats, One chat, One chat phone',
      'write "Everybody starts here": above Landing',
    );
    expect(says).toMatch(/^Done:\n {2}new Landing: .+/u);
    expect(says).toContain(
      [
        '  lined up "1 Start": Landing, Landing phone, Sign in',
        '  lined up "2 Chats": Your chats, One chat, One chat phone',
        '  wrote "Everybody starts here" above Landing',
        "Not done:",
        '  line 1: no page is called "Cart"',
      ].join("\n"),
    );
    const page = await bens();
    const rows = [
      '"1 Start": Landing, Landing phone, Sign in',
      '"2 Chats": Your chats, One chat, One chat phone',
    ];
    expect(rowsAt(page)).toEqual(rows);
    expect(pilesAt(page)).toEqual([]);
    // they are the agent's words, and no questions
    const notes = [...page.copy.notes.values()];
    expect(notes.map(({ by, asks }) => [by, asks])).toEqual(
      Array.from({ length: 3 }, () => ["Ada's agent", undefined]),
    );
    expect(await claude.reads()).toContain(
      [
        "Here: Ben",
        "Remarks:",
        '  Ada\'s agent: "Everybody starts here"',
        "The pages lie in rows:",
        ...rows.map((row) => `  ${row}`),
        "",
        "Landing: screen, 1280 x 800",
      ].join("\n"),
    );
    // one page is only that
    expect(await claude.readsPage("Sign in")).not.toMatch(/rows|1 Start/u);

    const back = await claude.undoes();
    expect(back).toMatch(/^Taken back:\n {2}the arrow Enter -> Sign in is gone\n/u);
    expect(back).toMatch(/\n {2}"1 Start" is gone\n {2}"2 Chats" is gone\n {2}"Everybody.+ gone$/u);
    const { copy } = await bens();
    expect([textOf(page), copy.places.size, copy.notes.size]).toEqual(["", 0, 0]);
  });

  it("pages count as large as they are once the call is done, also when they grow with it", async () => {
    const { bens, claude } = await shop();
    const rows = Array.from({ length: 30 }, (_, k) => `Row ${String(k)}: 80 high`);
    await claude.draws(
      ...["add List: screen, 390 x 844", ...rows.map((row) => `  ${row}`)],
      // a phone, since it doesn't say how large it is
      ...["add Help: screen", ...screens("Cart", "Pay", "Done")],
      'line up "1 Start": List, Help, Cart',
      'line up "2 Pay": Pay, Done',
    );
    const lies = ['"1 Start": List, Help, Cart', '"2 Pay": Pay, Done'];
    const page = await bens();
    expect(rowsAt(page)).toEqual(lies);
    expect(pilesAt(page)).toEqual([]);
    const [list = 0, help = 0, cart = 0] = ["List", "Help", "Cart"].map(
      (name) => page.copy.places.get(name)?.[0],
    );
    expect(help - list).toBe(cart - help);

    await claude.draws(...rows.map((row) => `add Cart.${row}`), "add Cart.More: 900 high");
    expect(rowsAt(await bens())).toEqual(lies);
    expect(pilesAt(page)).toEqual([]);
  });

  it("two agents put pages in rows at the same moment, and nothing lies on anything else", async () => {
    const { id, ada, bens, claude } = await shop();
    const other = agentAt(id, ada, "b");
    await claude.draws(...screens("Home", "List", "Cart", "Pay"));
    await other.reads();
    // both know the same board, and one of them comes second
    const [, heard] = await Promise.all([
      claude.draws('line up "1 Shop": Home, List', "add List.Plants: 1200 high"),
      other.draws(...screens("Help"), 'line up "2 Buy": Cart, Pay, Help', "set Home: below Cart"),
    ]);
    const page = await bens();
    expect(pilesAt(page)).toEqual([]);
    expect(rowsAt(page)).toContain('"2 Buy": Cart, Pay, Help');
    // what one of them has written isn't a question to the other
    expect(`${heard}\n${await other.reads()}`).toContain(
      'Plants: 1200 high, in List, first; says: "1 Shop"',
    );
  });

  it("a line means the page that the agent has seen, whatever it's called by now", async () => {
    const { bens, draws, claude } = await shop();
    await claude.draws(...screens("Home", "Cart", "Pay"));
    await draws([{ do: "rename", box: "Cart", name: "Basket" }]);
    await draws([{ ...PAGE, place: "first" }], { places: { Help: [0, 5_000] } });
    const says = await claude.draws('line up "1 Buy": Home, Cart', "set Pay: below Cart");
    expect(says).toContain('lined up "1 Buy": Home, Cart\n  Pay is now below Cart\n');
    expect(says).toContain("Ben: Cart is now called Basket");
    const page = await bens();
    expect(rowsAt(page)).toContain('"1 Buy": Home, Basket');
    expect(page.copy.places.get("Pay")?.[0]).toBe(page.copy.places.get("Basket")?.[0]);
    expect(page.copy.places.get("Help")).toEqual([0, 5_000]);
    expect(pilesAt(page)).toEqual([]);
  });

  it("says what's wrong line by line, and an unknown word gets those for a board as well", async () => {
    const { claude } = await shop();
    const words =
      "add, set, move, rename or remove, and one for the board with line up, put or write";
    expect(
      await claude.draws(
        ...screens("Home"),
        "arrange Home",
        "set Home: below Cart",
        "set Cart: 40 wide",
        'remove "1 Start"',
      ),
    ).toBe(
      [
        "Done:",
        "  new Home: screen, 390 x 844, at the top level, first",
        "Not done:",
        `  line 2: I don't know \`arrange\`. A change starts with ${words}`,
        '  line 3: no page is called "Cart"',
        '  line 4: no box is called "Cart"',
        '  line 5: no sentence says "1 Start"',
      ].join("\n"),
    );
    // nothing changes with the second one, and it's done all the same
    const row = "line up: Home";
    expect([await claude.draws(row), await claude.draws(row)]).toEqual([
      "Done:\n  lined up Home",
      "Done:\n  lined up Home",
    ]);
  });

  it("nothing of a call is there when a page's name is taken by now, and it says so", async () => {
    const { bens, draws, claude } = await shop();
    await claude.draws(...screens("Home"));
    await draws([PAGE]);
    const says = await claude.draws(...screens("Help"), 'line up "1 Start": Home, Help');
    expect(says).toMatch(/^Nothing was done\.\nNot done:\n {2}.*Help.* is already there/u);
    expect((await bens()).copy.notes.size).toBe(0);
  });

  it("a sentence can stand at a box, and a heading can get other words", async () => {
    const { bens, claude } = await shop();
    await claude.draws(
      ...["add Home: screen, 390 x 844", '  "Danger zone": row'],
      ...screens("Cart", "Pay"),
      'line up "1 Shop": Home, Cart',
      'line up "2 Buying": Pay',
      'write "Never works": at Home.Danger zone',
    );
    expect(await claude.draws('rename "1 Shop": "1 Looking around"')).toMatch(/^Done:\n/u);
    expect(await claude.reads()).toContain(
      [
        "Remarks:",
        '  Ada\'s agent at Danger zone: "Never works"',
        "The pages lie in rows:",
        '  "1 Looking around": Home, Cart',
        '  "2 Buying": Pay',
      ].join("\n"),
    );
    expect(pilesAt(await bens())).toEqual([]);
    expect(await claude.undoes()).toBe('Taken back:\n  "1 Shop" is back');
  });

  it("a board with one row says nothing about it, and has its heading as a remark", async () => {
    const { bens, draws, claude } = await shop();
    await claude.draws(...screens("Home", "Cart"), 'line up "1 Start": Home, Cart');
    expect(await claude.reads()).toMatch(
      /^.+\nHere: Ben\nRemarks:\n {2}Ada's agent: "1 Start"\n\n/u,
    );
    // where something lies is no news, neither a page nor a sentence
    const { notes, places } = (await bens()).copy;
    const [[heading], [x, y] = [0, 0]] = [[...notes.values()], places.get("Home")];
    if (heading === undefined) throw new Error("There's no heading");
    await draws([], {
      places: { Cart: [x, y + 2_000] },
      notes: [{ ...heading, at: [x, y - 60] }],
    });
    const says = await claude.reads();
    expect(says).not.toContain("Since you looked last");
    expect(says).toContain('The pages lie in rows:\n  "1 Start": Home\n  Cart\n\n');
  });
});

describe("taking back", () => {
  it("goes stroke by stroke, and never takes back somebody else's", async () => {
    const { id, ada, bens, draws, claude } = await shop();
    const other = agentAt(id, ada, "b");
    await claude.draws(...screens("Home", "Cart"));
    await claude.draws("add Home.Buy: button", "add Home.Buy -> Cart: opens");
    await claude.draws('line up "1 Shop": Home, Cart');
    await draws([PAGE]);
    expect(await other.undoes()).toBe(
      "Nothing was taken back: nothing of yours is left that can be. A box still goes with remove.",
    );
    expect(await claude.undoes()).toBe(
      [
        "Taken back:",
        '  "1 Shop" is gone',
        "Since you looked last:",
        "  Ben: new Help: screen, 390 x 844, at the top level, after Cart",
      ].join("\n"),
    );
    // nobody had put them anywhere before that
    expect([...(await bens()).copy.places]).toEqual([]);
    expect(await claude.undoes()).toBe(
      "Taken back:\n  the arrow Buy -> Cart is gone\n  Buy is gone",
    );
    expect(await claude.undoes()).toBe("Taken back:\n  Cart is gone\n  Home is gone");
    expect(await claude.undoes()).toContain("nothing of yours is left");
    expect(textOf(await bens())).toBe("Help: screen, 390 x 844");
    // whatever it has done since then can go as well
    await claude.draws("add Help.Text: text");
    expect(await claude.undoes()).toBe("Taken back:\n  Text is gone");
    await claude.draws("line up: Help");
    expect(await claude.undoes()).toBe("Taken back:\n  what was moved lies where it did before");
  });

  it("leaves what others have worked on, says so, and goes on with the one before", async () => {
    const { bens, draws, claude } = await shop();
    await claude.draws(...screens("First"));
    await claude.draws(...screens("Home", "Cart"), 'line up "1 Shop": Home, Cart');
    await draws([{ do: "add", into: "Home", box: { name: "Menu" } }], {
      places: { Cart: [0, 3_000] },
    });
    const says = await claude.undoes();
    expect(says).toContain("Taken back:\n  Cart is gone\n");
    expect(says).toContain(
      "Not taken back, because of what others have done since:\n  Home\nSince you",
    );
    expect(textOf(await bens())).toMatch(/^First: screen, .+\n+Home: screen, .+\n {2}Menu$/u);
    // nothing is left of a stroke when others need all of it
    await claude.draws("add Home.Foot");
    await draws([{ do: "rename", box: "Home.Foot", name: "Bar" }]);
    expect(await claude.undoes()).toMatch(
      /^Nothing was taken back\.\nNot taken back, because .+:\n {2}Home\.Bar\n/u,
    );
    expect(await claude.undoes()).toBe("Taken back:\n  First is gone");
  });

  it("waits for somebody who has a part of it in hand, and never takes the one before instead", async () => {
    const { bens, claude } = await shop();
    await claude.draws(...screens("First"));
    await claude.draws(...screens("Home", "Cart"), 'line up "1 Shop": Home, Cart');
    const page = await bens();
    page.wire.hand({ box: "Home", does: "types" });
    await vi.waitFor(async () => {
      expect(await claude.reads()).toContain("Ben has selected Home");
    }, 3_000);
    const says = "Nothing was taken back.\nNot taken back, because of what others have done since:";
    for (let k = 1; k <= 2; k++) {
      expect(await claude.undoes()).toBe(`${says}\n  Ben is typing in Home right now`);
    }
    expect(rowsAt(await bens())).toEqual(["First", '"1 Shop": Home, Cart']);
    page.wire.hand({ does: "looks" });
    await vi.waitFor(async () => {
      expect(await claude.reads()).not.toContain("selected");
    }, 3_000);
    expect(await claude.undoes()).toBe(
      'Taken back:\n  Cart is gone\n  Home is gone\n  "1 Shop" is gone',
    );
    expect(textOf(await bens())).toBe("First: screen, 390 x 844");
  });

  it("brings back somebody's page with everything in it, right where it stood", async () => {
    const { bens, draws, claude } = await shop();
    await draws(
      [
        { do: "add", box: { name: "Home", kind: "screen", inside: [{ name: "Menu" }] } },
        { ...PAGE, box: { ...PAGE.box, inside: [{ name: "Text", kind: "text", words: "Hello" }] } },
        { do: "connect", arrow: { from: "Home.Menu", to: "Help", does: "opens" } },
      ],
      { places: { Help: [700, 40] }, notes: [{ id: "n", says: "Is that all?", on: "Help.Text" }] },
    );
    const has = async () => {
      const page = await bens();
      return { text: textOf(page), places: page.copy.places, notes: page.copy.notes };
    };
    const before = structuredClone(await has());
    await claude.reads();
    await claude.draws("remove Help", "add Home.Foot");
    // what somebody has said there goes with it, and never stands at the next box with that name
    expect(await has()).toMatchObject({ text: "Home: screen\n  Menu\n  Foot", notes: new Map() });
    expect(await claude.undoes()).toBe(
      'Taken back:\n  Foot is gone\n  new Help: screen, 390 x 844, with 1 box in it, at the top level, after Home\n  new arrow Menu -> Help: opens\n  "Is that all?" is back',
    );
    expect(await has()).toEqual(before);
  });

  it("brings back a sentence, and takes away a question that nobody has answered", async () => {
    const { bens, draws, claude } = await shop();
    await claude.draws(...screens("Home"));
    await draws([], { notes: [{ id: "n", says: "Ask first", at: [0, -200] }] });
    await claude.reads();
    expect(await claude.draws('remove "Ask first"')).toBe('Done:\n  "Ask first" is gone');
    expect(await claude.undoes()).toBe('Taken back:\n  "Ask first" is back');
    const { notes } = (await bens()).copy;
    expect(notes.get("n")).toMatchObject({ says: "Ask first", by: "Ben" });
    await claude.asks("Home", "Which color?");
    expect(await claude.undoes()).toBe('Taken back:\n  "Which color?" is gone');
    await bens();
    expect([...notes.keys()]).toEqual(["n"]);
  });

  it("answers no question when it removes the box, and writes something elsewhere", async () => {
    const { id, ada, claude } = await shop();
    const other = agentAt(id, ada, "b");
    await claude.draws(...screens("Home", "Cart"), "add Home.Plant: row");
    await claude.asks("Plant", "Which color?");
    await other.reads();
    await other.draws("remove Plant", 'write "Ask first": above Cart');
    expect(await claude.reads()).toContain(
      'takes away your question at Plant, "Which color?", without an answer; says: "Ask first"',
    );
  });

  it("opens a question again when it takes back the answer from the chat", async () => {
    const { id, ada, claude } = await shop();
    const other = agentAt(id, ada, "b");
    await claude.draws(...screens("Home"));
    await claude.asks("Home", "Which color?");
    await claude.answers("Red");
    await other.reads();
    expect(await claude.undoes()).toBe('Taken back:\n  "Which color?" is back\n  "Red" is gone');
    expect(await other.reads()).toContain(
      'Ada\'s agent: takes away a remark: "Red"; asks at Home: "Which color?"',
    );
    await expect(claude.asks("Home", "Which size?")).rejects.toThrow("still open");
  });
});
