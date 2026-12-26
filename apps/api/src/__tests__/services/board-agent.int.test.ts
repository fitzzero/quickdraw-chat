// Agents at a board. Their key is a way to sign in, so first what it doesn't
// open: a server with the real sign-in, its routes and its push route. Then what
// an agent does with it, through its tools and beside a page of a person.

import express from "express";
import { PROTOCOL_VERSION } from "@fitzzero/quickdraw-core";
import { issueSession } from "@fitzzero/quickdraw-core/server/auth";
import { createTestApp, type TestApp } from "@fitzzero/quickdraw-core/testing";
import { writeText } from "@fitzzero/quickdraw-ui/bones";
import { resetDatabase, testDb, testPrisma } from "@project/db/testing";
import { AGENT, contracts } from "@project/shared";
import { io } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boardKeyFor, createAgentsRouter, takesBoardKeys } from "../../auth/board-keys.js";
import { boardTools } from "../../board-tools.js";
import { createBoards } from "../../services/board/rooms.js";
import { services } from "../../services/index.js";
import { registerPushRoutes } from "../../services/push-subscription/rest.js";
import { createTestUser } from "../factories/user-factory.js";
import { createTestAuth, TEST_JWT_SECRET, TEST_WEB_ORIGIN } from "../utils/auth.js";
import { BoardPage } from "../utils/board-page.js";
import { takeATurn } from "../utils/board-turn.js";

const auth = createTestAuth();
let app: TestApp<typeof services>;
let boards: ReturnType<typeof createBoards>;
const pages: BoardPage[] = [];

beforeEach(async () => {
  await resetDatabase();
  const routes = express();
  routes.use(express.json());
  routes.use(auth.routes);
  app = await createTestApp({
    services,
    db: testDb,
    app: routes,
    auth: auth.server,
    // ── quickdraw-game:start ──
    // the game's parties are host mode, which runs over peer links
    peers: true,
    // ── quickdraw-game:end ──
  });
  boards = createBoards(testDb);
  registerPushRoutes(routes, auth.keys);
  const { dispatcher } = app.server;
  routes.use(createAgentsRouter({ dispatcher, prisma: testPrisma, jwtSecret: TEST_JWT_SECRET }));
});
afterEach(async () => {
  for (const page of pages.splice(0)) page.close();
  await boards.close();
  await app.close();
  vi.unstubAllEnvs();
});

const keyOf = (userId: string): Promise<string> => boardKeyFor(userId, testPrisma, TEST_JWT_SECRET);

/** One call over HTTP, at any path. */
async function post(path: string, token: string | undefined, input: object = {}) {
  const response = await fetch(`${app.url}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token !== undefined && { Authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(input),
  });
  const body: unknown = await response.json().catch(() => undefined);
  return { status: response.status, body };
}
const atBoards = (method: string, key: string | undefined, input: object = {}) =>
  post(`/agents/boardService/${method}`, key, input);

/** A board of Ada's, on which Ben may draw and Cleo may look. Dan has nothing to do with it. */
async function shop() {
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
  const { id } = await testPrisma.board.create({ data: { title: "Shop", ownerId: ada.id, acl } });
  return { id, ada: ada.id, ben: ben.id, cleo: cleo.id, dan: dan.id };
}

/** One session of an agent, with its tools. */
function agentOf(userId: string) {
  const access = { api: () => app.url, web: () => TEST_WEB_ORIGIN, key: () => keyOf(userId) };
  const tools = new Map(boardTools(access).map(({ name, handler }) => [name, handler]));
  return async (name: string, input: object): Promise<string> =>
    (await tools.get(name)?.({ arguments: input })) ?? "no such tool";
}

/** A page of a person, that has the board. */
async function pageAt(id: string, userId: string, name: string): Promise<BoardPage> {
  const page = new BoardPage(app.url, id, name, { userId });
  pages.push(page);
  await vi.waitFor(() => {
    expect(page.isDone).toBe(true);
  }, 3_000);
  return page;
}
const textOf = (page: BoardPage): string => writeText(page.copy.shown).trim();
const HOME = "add Home: screen, 390 x 844";

describe("a key for boards", () => {
  it("opens no other service", async () => {
    const { ada } = await shop();
    const key = await keyOf(ada);
    for (const [name, { methods }] of Object.entries(contracts)) {
      if (name === "boardService") continue;
      const said = new Set<number>();
      for (const method of Object.keys(methods)) {
        const { status } = await post(`/agents/${name}/${method}`, key);
        said.add(status);
      }
      // each of them is refused, some for their empty input before anybody asks who it is
      expect([name, said.has(403)]).toEqual([name, true]);
      const other = [...said].filter((status) => status !== 403 && status !== 422);
      expect([name, other]).toEqual([name, []]);
    }
  });

  it("is no sign-in: no route and no socket takes it, and nobody gets signed out with it", async () => {
    const { ada } = await shop();
    const { token } = await issueSession(auth.keys, ada, { provider: "test" });
    const key = await keyOf(ada);
    for (const sent of [key, key.replace(/^board_/u, "")]) {
      for (const [path, expected] of [
        // it answers everybody like that, and has ended nothing, as we'll see
        ["/auth/logout", 204],
        ["/auth/logout-all", 401],
        ["/api/push/resubscribe", 401],
        ["/qd/userService/getMe", 401],
        ["/qd/boardService/list", 401],
      ] as const) {
        const { status } = await post(path, sent);
        expect([path, status]).toEqual([path, expected]);
      }
      const me = await fetch(`${app.url}/auth/me`, {
        headers: { Authorization: `Bearer ${sent}` },
      });
      expect(me.status).toBe(401);
      const socket = io(app.url, {
        reconnection: false,
        transports: ["websocket"],
        auth: { token: sent, qd: { protocol: PROTOCOL_VERSION, client: "test" } },
      });
      const said = await new Promise<string>((resolve) => {
        socket.once("qd:hello", () => {
          resolve("hello");
        });
        socket.once("connect_error", () => {
          resolve("refused");
        });
      });
      socket.disconnect();
      expect(said).toBe("refused");
    }
    // she is still signed in, and so is her agent
    expect((await post("/qd/userService/getMe", token)).status).toBe(200);
    expect((await atBoards("list", key)).status).toBe(200);
  });

  it("is all that its own entrance takes", async () => {
    const { ada } = await shop();
    const { token } = await issueSession(auth.keys, ada, { provider: "test" });
    expect((await atBoards("list", token)).status).toBe(401);
    expect((await atBoards("list", `board_${token}`)).status).toBe(401);
    expect((await atBoards("list", undefined)).status).toBe(401);
    const cookie = await fetch(`${app.url}/agents/boardService/list`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${token}`,
        Origin: TEST_WEB_ORIGIN,
      },
      body: "{}",
    });
    expect(cookie.status).toBe(401);
  });

  it("ends at once when somebody takes it back, or signs out everywhere", async () => {
    const { ada, ben } = await shop();
    const [adas, bens] = [await keyOf(ada), await keyOf(ben)];
    await testPrisma.session.deleteMany({ where: { userId: ada, provider: "board-key" } });
    expect((await atBoards("list", adas)).status).toBe(401);
    expect((await atBoards("list", bens)).status).toBe(200);
    const { token } = await issueSession(auth.keys, ben, { provider: "test" });
    expect((await post("/auth/logout-all", token)).status).toBe(204);
    expect((await atBoards("list", bens)).status).toBe(401);
  });

  it("ends in the middle of a call, too", async () => {
    const { id, ada } = await shop();
    const key = await keyOf(ada);
    await takeATurn({ userId: ada, kind: "board-agent", serviceAccess: {} });
    const turns = vi.spyOn(boards, "inTurn");
    const late = atBoards("change", key, { id, agent: "a", lines: HOME });
    // it waits for its turn, and meanwhile the key is taken back
    await vi.waitFor(() => {
      expect(turns).toHaveBeenCalled();
    });
    await testPrisma.session.deleteMany({ where: { provider: "board-key" } });
    expect((await late).status).toBe(403);
    expect(textOf(await pageAt(id, ada, "ada's"))).toBe("");
  });

  it("gives an agent the rights of its person, and never more", async () => {
    const { id, ada, ben, cleo, dan } = await shop();
    const boss = await createTestUser({ serviceAccess: { boardService: "Admin" } });
    const visit = { id, agent: "a" };
    for (const [userId, read, change] of [
      [ada, 200, 200],
      [ben, 200, 200],
      [cleo, 200, 403],
      [dan, 403, 403],
      // an administrator's agent has no more than anybody else's
      [boss.id, 403, 403],
    ] as const) {
      const key = await keyOf(userId);
      expect((await atBoards("read", key, visit)).status).toBe(read);
      expect((await atBoards("change", key, { ...visit, lines: "add Box" })).status).toBe(change);
    }
    const key = await keyOf(ada);
    for (const [method, input] of [
      ["share", { id, userId: dan, level: "Read" }],
      ["setLevel", { id, userId: ben, level: "Read" }],
      ["unshare", { id, userId: ben }],
      ["delete", { id }],
      ["adminList", {}],
      ["adminDelete", { id }],
    ] as const) {
      expect([method, (await atBoards(method, key, input)).status]).toEqual([method, 403]);
    }
  });

  it("is the same one for each session of an agent, until it's about to end", async () => {
    const { ada } = await shop();
    const [first, second] = [await keyOf(ada), await keyOf(ada)];
    expect((await atBoards("list", first)).status).toBe(200);
    expect((await atBoards("list", second)).status).toBe(200);
    expect(await testPrisma.session.count({ where: { provider: "board-key" } })).toBe(1);
    const expiresAt = new Date(Date.now() + 60 * 60_000);
    await testPrisma.session.updateMany({ where: { userId: ada }, data: { expiresAt } });
    expect((await atBoards("list", await keyOf(ada))).status).toBe(200);
    expect(await testPrisma.session.count({ where: { provider: "board-key" } })).toBe(2);
  });

  it.each([
    ["development", undefined, true],
    ["development", "http://192.168.0.7:4000", true],
    ["development", "https://dev.example.com", false],
    ["production", "https://app.example.com", false],
    ["staging", undefined, false],
  ])("counts only on the developer's machine: %s, %s", (env, url, takes) => {
    vi.stubEnv("NODE_ENV", env);
    vi.stubEnv("API_URL", url);
    expect(takesBoardKeys()).toBe(takes);
  });
});

describe("an agent at a board", () => {
  it("makes one, draws on it, and everybody there sees it at once", async () => {
    const { ada } = await shop();
    const tool = agentOf(ada);
    const made = await tool("board_new", { title: "Plants" });
    // the first answer explains the language, and no other one does
    expect(made).toContain("One line is one box.");
    const address = /http:\S+/u.exec(made)?.[0] ?? "";
    const { id } = await testPrisma.board.findFirstOrThrow({ where: { title: "Plants" } });
    expect(address).toBe(`${TEST_WEB_ORIGIN}/experimental/board/${id}`);

    const page = await pageAt(id, ada, "ada's");
    const lines = `${HOME}\nadd Home.Plant: row, many\nadd Home.Plant.Name: title "Monstera"`;
    expect(await tool("board_change", { board: address, lines })).toMatch(/^Done:\n {2}new Home/u);
    await vi.waitFor(() => {
      expect(textOf(page)).toContain('Name: title "Monstera"');
    }, 1_000);
    expect(await tool("board_read", {})).toContain(`${id}: "Plants"`);
  });

  it("reads who is there, what they have selected, and what they say", async () => {
    const { id, ada, ben } = await shop();
    const page = await pageAt(id, ben, "ben's");
    const [mine, other] = [agentOf(ada), agentOf(ada)];
    await mine("board_change", { board: id, lines: `${HOME}\nadd Home.Menu\nadd Shop: screen` });
    await vi.waitFor(() => {
      expect(page.isDone && textOf(page).includes("Menu")).toBe(true);
    });
    page.draw([], { notes: [{ id: "n", says: "Is that all?", on: "Home.Menu" }] });
    await vi.waitFor(async () => {
      page.wire.hand({ box: "Home.Menu", does: "looks" });
      // two agents of one person are two
      await other("board_read", { board: id });
      const says = await mine("board_read", { board: id });
      expect(says).toContain("Here: Ben, Ada's agent\nBen has selected Menu");
      expect(says).toContain('Remarks:\n  Ben at Home.Menu: "Is that all?"');
      expect(says).toContain("\n\nHome: screen, 390 x 844\n  Menu\n");
    });
    const only = await mine("board_read", { board: id, page: "Shop" });
    expect(only).toContain("\n\nShop: screen");
    expect(only).not.toContain("844");
    expect(await mine("board_read", { board: id, page: "Cart" })).toBe(
      'There\'s no page "Cart". The pages are: Home, Shop',
    );
    // and Ben sees both of them
    await vi.waitFor(() => {
      const agents = [...page.hands].filter(([name]) => name.startsWith(AGENT));
      expect(agents.map(([, { by }]) => by)).toEqual([
        { id: ada, name: "Ada's agent", isAgent: true },
        { id: ada, name: "Ada's agent", isAgent: true },
      ]);
    });
  });

  it("has gone a while after its last call", async () => {
    await boards.close();
    boards = createBoards(testDb, { visit: 200 });
    const { id, ada, ben } = await shop();
    const page = await pageAt(id, ben, "ben's");
    await agentOf(ada)("board_read", { board: id });
    // the others have seen it, and hear that it has gone
    await vi.waitFor(() => {
      const [agent] = [...page.hands].filter(([name]) => name.startsWith(AGENT));
      expect(agent?.[1].by.name).toBe("Ada's agent");
      expect(agent?.[1].does).toBeUndefined();
    });
  });

  it("isn't there more than five times for one person", async () => {
    const { id, ada, cleo } = await shop();
    const page = await pageAt(id, ada, "ada's");
    // she may only look
    const key = await keyOf(cleo);
    for (let k = 1; k <= 8; k++) await atBoards("read", key, { id, agent: String(k) });
    await vi.waitFor(() => {
      const there = [...page.hands].flatMap(([name, { does }]) =>
        does === undefined ? [] : [name],
      );
      expect(there).toEqual([4, 5, 6, 7, 8].map((k) => `${AGENT}${cleo}:${String(k)}`));
    });
    const { token } = await issueSession(auth.keys, ada, { provider: "test" });
    expect((await post("/qd/boardService/read", token, { id, agent: "a" })).status).toBe(403);
  });

  it("draws on what it has seen, and hears what the others did meanwhile", async () => {
    const { id, ada, ben } = await shop();
    const tool = agentOf(ada);
    await tool("board_change", { board: id, lines: `${HOME}\nadd Home.Menu\nadd Home.Foot` });
    const page = await pageAt(id, ben, "ben's");
    page.draw([{ do: "rename", box: "Home.Menu", name: "List" }]);
    page.draw([{ do: "add", into: "Home", box: { name: "Menu", wide: 40 } }]);
    await vi.waitFor(() => {
      expect(page.isDone).toBe(true);
    });
    const lines = 'add Home.Menu.Save: button "Save"\nset Home.Cart: 80 wide\nremove Foot';
    const says = await tool("board_change", { board: id, lines });
    // what the agent calls Menu is the box that it has seen under this name
    expect(says).toBe(
      [
        "Done:",
        '  new "Save": button, in List, first',
        "  Foot is gone",
        "Not done:",
        '  line 2: no box is called "Home.Cart"',
        "Since you looked last:",
        "  Ben: Menu is now called List",
        "  Ben: new Menu: 40 wide, in Home, after Foot",
      ].join("\n"),
    );
  });

  it("has to read again when it has missed too much, or the server has restarted", async () => {
    const { id, ada } = await shop();
    const tool = agentOf(ada);
    await tool("board_change", { board: id, lines: HOME });
    await tool("board_change", { board: id, lines: "add Home.Menu" });
    await boards.close();
    boards = createBoards(testDb);
    const page = await pageAt(id, ada, "ada's");
    page.draw([{ do: "rename", box: "Home.Menu", name: "List" }]);
    await vi.waitFor(() => {
      expect(page.isDone).toBe(true);
    });
    // the drawing as it was isn't there any more, but what has moved since is known
    await boards.close();
    boards = createBoards(testDb);
    const lines = "add Home.Menu.Save";
    expect(await tool("board_change", { board: id, lines })).toBe(
      "Nothing was done. Too much has changed since you looked last: read the board again",
    );
    expect(await tool("board_read", { board: id })).toContain("List");
    expect(await tool("board_change", { board: id, lines: "add Home.List.Save" })).toContain(
      "Done",
    );
  });

  it("says in words what went wrong", async () => {
    const { ada } = await shop();
    const tool = agentOf(ada);
    await expect(tool("board_read", { board: "nowhere" })).rejects.toThrow("no such board");
    await testPrisma.session.deleteMany({ where: { userId: ada } });
    await expect(tool("board_read", {})).rejects.toThrow("key was taken back");
    const access = { web: () => "", key: () => Promise.resolve("board_x") };
    const read = (api: string) =>
      boardTools({ ...access, api: () => api })[0]?.handler({ arguments: {} });
    await expect(read("http://127.0.0.1:1")).rejects.toThrow("doesn't answer");
    await expect(read(`${app.url}/elsewhere`)).rejects.toThrow("takes no keys");
  });

  it("asks for its key again when it couldn't get it at first", async () => {
    const { id, ada } = await shop();
    let isUp = false;
    const [read] = boardTools({
      api: () => app.url,
      web: () => TEST_WEB_ORIGIN,
      key: () => (isUp ? keyOf(ada) : Promise.reject(new Error("no database"))),
    });
    await expect(read?.handler({ arguments: {} })).rejects.toThrow("no database");
    isUp = true;
    expect(await read?.handler({ arguments: {} })).toContain(id);
  });

  it("can't be anybody else: neither a page nor another person's agent", async () => {
    const { id, ada, ben } = await shop();
    await agentOf(ada)("board_change", { board: id, lines: HOME });
    const page = await pageAt(id, ben, "ben's");
    await vi.waitFor(() => {
      expect(page.copy.n).toBeGreaterThan(0);
    });
    const { token } = await issueSession(auth.keys, ben, { provider: "test" });
    const key = await keyOf(ben);
    const name = `${AGENT}${ada}:a`;
    await atBoards("read", await keyOf(ada), { id, agent: "a" });
    const sent = { id: "s", at: 1, changes: [{ do: "remove", box: "Home" }] };
    for (const [path, bearer] of [
      ["/qd", token],
      ["/agents", key],
    ] as const) {
      for (const as of [name, "ben's"]) {
        const { status } = await post(`${path}/boardService/stroke`, bearer, {
          id,
          sent: { ...sent, page: as },
        });
        expect([path, as, status === 200]).toEqual([path, as, false]);
      }
    }
    expect(textOf(page)).toBe("Home: screen, 390 x 844");
    // nor does a page come under such a name
    const other = new BoardPage(app.url, id, name, { userId: ben });
    pages.push(other);
    await expect(other.wire.enter()).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
