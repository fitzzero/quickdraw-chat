// The closed door of a board, over real sockets. Whoever may share the board hears
// who knocks, and nobody else does. And whoever knocks learns nothing.

import type { StreamSubscribeReply } from "@fitzzero/quickdraw-core";
import { emitWithAck, expectBudget, streamFrames } from "@fitzzero/quickdraw-core/testing";
import { boardContract } from "@project/shared";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AppPrincipal } from "../../quickdraw.js";
import { boards } from "../../services/board/rooms.js";
import { createTestUser } from "../factories/user-factory.js";
import {
  agent,
  startTestApp,
  user,
  type ApiConnection,
  type ApiTestApp,
  type StartOptions,
} from "../utils/app.js";

let app: ApiTestApp;
async function start(options: StartOptions = {}): Promise<void> {
  app = await startTestApp(options);
}
beforeEach(() => start());
afterEach(async () => {
  await app.close();
});

/** Ada's board, and Ben, who has only its address. */
async function shop() {
  const [ada, ben] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const owner = app.as(user(ada.id)).boardService;
  const { id } = await owner.create({ title: "Shop" });
  return { id, ada: ada.id, ben: ben.id, owner };
}

/** Listens at the door of a board. Answers with why not, or with who is there. */
async function listen({ socket }: ApiConnection, scope: string): Promise<string | string[]> {
  const frame = { s: "boardService", stream: "knocks", scope };
  const reply = await emitWithAck<StreamSubscribeReply>(socket, "qd:stream:sub", frame);
  return reply.ok ? namesIn(reply.seed[0]) : reply.e.code;
}
const { item: knocksSchema } = boardContract.streams.knocks;
const namesIn = (item: unknown): string[] =>
  knocksSchema.parse(item).people.map(({ name }) => name);

/** Waits until somebody who listens has heard that these are there. */
const hears = ({ socket }: ApiConnection, ...names: string[]) =>
  vi.waitFor(() => {
    const [last] = app
      .frames({ ...streamFrames(boardContract, "knocks"), socketId: socket.id })
      .slice(-1);
    expect(namesIn(last?.data[3])).toEqual(names);
  });

it("tells whoever may let somebody in, until that has happened", async () => {
  const { id, ada, ben, owner } = await shop();
  const [host, guest] = [await app.connect(user(ada)), await app.connect(user(ben))];
  expect(await listen(host, id)).toEqual([]);
  expect(await guest.call.boardService.knock({ id })).toEqual({});
  await hears(host, "Ben");
  // whoever may let others in and comes later sees it as well
  expect(await listen(await app.connect(user(ada)), id)).toEqual(["Ben"]);

  await owner.share({ id, userId: ben, level: "Read" });
  await hears(host);
  const { data } = await app.frames.waitFor({ event: "qd:event", userId: ben });
  expect(JSON.stringify(data)).toContain(JSON.stringify({ id, canDraw: false }));
  // from now on he comes and goes without it
  guest.close();
  expect((await owner.listShares({ id })).map(({ userId }) => userId)).toEqual([ben]);
});

it("lets go of somebody with the last page that they have there", async () => {
  const { id, ada, ben } = await shop();
  const host = await app.connect(user(ada));
  await listen(host, id);
  const [one, two] = [await app.connect(user(ben)), await app.connect(user(ben))];
  await one.call.boardService.knock({ id });
  await two.call.boardService.knock({ id });
  one.close();
  await vi.waitFor(() => {
    expect(app.server.io.sockets.sockets.has(one.socket.id ?? "")).toBe(false);
  });
  // so that whatever that has set off is over
  await two.call.boardService.list({});
  expect(boards().doors.at(id)).toHaveLength(1);
  two.close();
  await hears(host);
});

it("lets go of them after a while, too", async () => {
  await app.close();
  await start({ boards: { knock: 100, open: 100 } });
  const { id, ada, ben } = await shop();
  const [host, guest] = [await app.connect(user(ada)), await app.connect(user(ben))];
  await listen(host, id);
  await guest.call.boardService.knock({ id });
  await hears(host, "Ben");
  await hears(host);
});

it("is heard by nobody who couldn't let somebody in, nor by an agent", async () => {
  const { id, ada, ben, owner } = await shop();
  const [cleo, dan, eva, admin] = [
    await createTestUser(),
    await createTestUser(),
    await createTestUser(),
    await createTestUser({ serviceAccess: { boardService: "Admin" } }),
  ];
  await owner.share({ id, userId: cleo.id, level: "Read" });
  await owner.share({ id, userId: dan.id, level: "Moderate" });
  await owner.share({ id, userId: eva.id, level: "Admin" });
  const key: AppPrincipal = { userId: ada, kind: "board-agent", serviceAccess: {} };
  const cases: [who: string, principal: AppPrincipal | null, says: string | string[]][] = [
    ["the owner", user(ada), []],
    ["somebody else who may share it", user(eva.id), []],
    ["an administrator", user(admin.id), []],
    ["somebody who draws", user(dan.id), "FORBIDDEN"],
    ["somebody who looks", user(cleo.id), "FORBIDDEN"],
    ["a stranger", user(ben), "FORBIDDEN"],
    ["the owner's agent", agent(ada), "FORBIDDEN"],
    ["the same with a key", key, "FORBIDDEN"],
    ["nobody", null, "UNAUTHENTICATED"],
  ];
  for (const [who, principal, says] of cases) {
    const connection = await app.connect(principal);
    expect([who, await listen(connection, id)]).toEqual([who, says]);
    connection.close();
  }

  // and that ends with somebody's level
  const [other, guest] = [await app.connect(user(eva.id)), await app.connect(user(ben))];
  await listen(other, id);
  await owner.setLevel({ id, userId: eva.id, level: "Moderate" });
  await app.frames.waitFor({ event: "qd:revoked", socketId: other.socket.id });
  await guest.call.boardService.knock({ id });
  await vi.waitFor(() => {
    expect(boards().doors.at(id)).toHaveLength(1);
  });
  await other.call.boardService.list({});
  const heard = { ...streamFrames(boardContract, "knocks"), socketId: other.socket.id };
  expect(app.frames(heard)).toEqual([]);
});

it("tells a stranger the same, whatever is behind the door", async () => {
  const { id, ada, ben, owner } = await shop();
  const { id: cleo } = await createTestUser({ name: "Cleo" });
  const [host, first] = [await app.connect(user(ada)), await app.connect(user(cleo))];
  await listen(host, id);
  await first.call.boardService.knock({ id });
  await hears(host, "Cleo");

  /** All that somebody's page hears when it knocks there. */
  const knock = async (board: string): Promise<string> => {
    const page = await app.connect(user(ben));
    const { call, socket } = page;
    await call.boardService.knock({ id: board });
    await call.boardService.list({});
    const { id: socketId = "" } = socket;
    const frames = app.frames({ socketId }).map(({ event, data }) => [event, data]);
    page.close();
    return JSON.stringify(frames).replaceAll(board, "board").replaceAll(socketId, "socket");
  };
  const nowhere = await knock("c".repeat(id.length));
  expect(await knock(id)).toBe(nowhere);
  expect(nowhere).toContain(ben);
  expect(nowhere).not.toContain(cleo);
  await hears(host, "Cleo");

  // nor does he hear that somebody has said no
  const guest = await app.connect(user(ben));
  await guest.call.boardService.knock({ id });
  await hears(host, "Cleo", "Ben");
  await owner.turnAway({ id, userId: ben });
  await hears(host, "Cleo");
  expect(await guest.call.boardService.knock({ id })).toEqual({});
  await guest.call.boardService.knock({ id: "nowhere" });
  expect(boards().doors.at(id)).toHaveLength(1);
  // and too many knocks are too many everywhere
  for (const board of [id, "nowhere"]) {
    await expect(guest.call.boardService.knock({ id: board })).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  }
});

it("costs the same, whatever is behind the door", async () => {
  const { id, ben } = await shop();
  const { call } = await app.connect(user(ben));
  const costs = async (board: string, name: string) => {
    const { measured } = await expectBudget(() => call.boardService.knock({ id: board }), { name });
    return measured;
  };
  const nowhere = await costs("c".repeat(id.length), "a knock where there's no board");
  expect(await costs(id, "a knock at a board")).toEqual(nowhere);
});
