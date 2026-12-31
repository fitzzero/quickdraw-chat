// What the page of one board says, against the real server. What is drawn there
// has its tests in the API (board.int.test.ts), at the end of the same wire.
import { createQuickdrawConnection, whoIsHere } from "@fitzzero/quickdraw-core/client/core";
import type { Newer, Start, Stroke } from "@fitzzero/quickdraw-ui/board";
import { testPrisma } from "@project/db/testing";
import type { PageHand } from "@project/shared/board-wire";
import { afterAll, beforeAll, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { otherServer } from "../../../api/src/__tests__/utils/other-server";
import { type Seen, openOne } from "./board";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

/** Ada's board, at which Ben may look. */
let [ada, ben, id] = ["", "", ""];
beforeEach(async () => {
  ada = (await createTestUser({ name: "Ada" })).id;
  ben = (await createTestUser({ name: "Ben" })).id;
  const acl = [{ userId: ben, level: "Read" }];
  ({ id } = await testPrisma.board.create({ data: { title: "Shop", ownerId: ada, acl } }));
});

/** Opens the board's page as somebody, or as nobody. */
function open(userId: string | null, board = id) {
  const connection = createQuickdrawConnection({
    url: app.url,
    auth: userId === null ? undefined : { principal: user(userId) },
    socketOptions: { reconnectionDelay: 20, reconnectionDelayMax: 50 },
  });
  const all: Seen[] = [];
  const one = openOne(connection, board, {
    here: whoIsHere(connection),
    show: (seen) => {
      all.push(seen);
    },
  });
  const heard: (Start | Stroke | Newer)[] = [];
  one.wire.follow((item) => {
    heard.push(item);
  });
  const lines: boolean[] = [];
  one.wire.line(({ isUp }) => {
    if (isUp !== lines.at(-1)) lines.push(isUp);
  });
  const hands: PageHand[] = [];
  one.wire.hands((hand) => {
    hands.push(hand);
  });
  connection.open();
  onTestFinished(() => {
    one.close();
    connection.close();
  });
  return { ...one, all, heard, lines, hands, connection };
}
const says = (page: ReturnType<typeof open>, what: Seen) =>
  vi.waitFor(() => {
    expect(page.all.at(-1)).toEqual(what);
  });
/** A stroke that puts a page on the board. */
const draws = ({ wire }: ReturnType<typeof open>, name: string) =>
  wire.send({
    id: name,
    page: wire.page,
    at: 0,
    changes: [{ do: "add", box: { name, kind: "screen" } }],
  });

it("says why there's no board", async () => {
  await says(open(null), { is: "signed out" });
  await says(open(ada, "nowhere"), { is: "not here" });
  const { id: stranger } = await createTestUser();
  const page = open(stranger);
  await says(page, { is: "not here" });
  // that's final for this page, also on the next connection
  await app.as(user(ada)).boardService.share({ id, userId: stranger, level: "Read" });
  const comesBack = new Promise<void>((resolve) => {
    page.connection.onReconnect(resolve);
  });
  page.connection.socket.io.engine.close();
  await comesBack;
  await says(open(stranger), { is: "there", title: "Shop", canDraw: false, canShare: false });
  expect(page.heard).toEqual([]);
});

it("is there once all of the board has come, and follows its title and one's level", async () => {
  const page = open(ben);
  const there = { is: "there", title: "Shop", canDraw: false, canShare: false } as const;
  await says(page, there);
  expect(page.all.find(({ is }) => is === "there")).toEqual(there);
  expect(page.heard).toMatchObject([{ n: 0, text: "" }]);
  await expect(page.rename("Mine")).rejects.toThrow();

  // another board is another matter
  const owner = app.as(user(ada)).boardService;
  const { id: plants } = await owner.create({ title: "Plants" });
  await owner.share({ id: plants, userId: ben, level: "Moderate" });
  await owner.update({ id, title: "Big shop" });
  await says(page, { ...there, title: "Big shop" });
  await owner.setLevel({ id, userId: ben, level: "Moderate" });
  await says(page, { ...there, title: "Big shop", canDraw: true });
  await owner.setLevel({ id, userId: ben, level: "Admin" });
  await says(page, { ...there, title: "Big shop", canDraw: true, canShare: true });
  const other = open(ada);
  await says(other, { is: "there", title: "Big shop", canDraw: true, canShare: true });
  await page.rename("Corner shop");
  await says(other, { is: "there", title: "Corner shop", canDraw: true, canShare: true });

  await owner.unshare({ id, userId: ben });
  await says(page, { is: "not here" });
  // whoever was there hears what has become of it, and everybody else only that there's nothing
  await owner.delete({ id });
  await says(other, { is: "deleted" });
  expect(other.all.filter(({ is }) => is === "not here")).toEqual([]);
  await says(open(ada), { is: "not here" });
});

it("stays there while the line is gone, and knows whether something is only on this page", async () => {
  const [page, other] = [open(ada), open(ben)];
  const there: Seen = { is: "there", title: "Shop", canDraw: true, canShare: true };
  await says(page, there);
  await says(other, { ...there, canDraw: false, canShare: false });
  other.wire.hand({ at: [1, 2] });
  await vi.waitFor(() => {
    expect(page.hands.at(-1)).toMatchObject({ page: other.wire.page, at: [1, 2] });
  });
  expect(page.wire.hasUnsent).toBe(false);
  const arrives = draws(page, "Home");
  expect(page.wire.hasUnsent).toBe(true);
  expect(await arrives).toMatchObject({ n: 1 });
  expect(page.wire.hasUnsent).toBe(false);

  // the line breaks after the next stroke has left, and nobody knows whether it arrived
  const before = page.all.length;
  for (const socket of app.server.io.of("/").sockets.values()) {
    socket.use(() => {
      socket.conn.close();
    });
  }
  await expect(draws(page, "Cart")).rejects.toThrow();
  expect(page.wire.hasUnsent).toBe(true);
  // whoever was there is out of sight until it's back
  expect(page.hands.at(-1)).toEqual({ page: other.wire.page, by: { id: ben, name: "Ben" } });
  await expect(draws(page, "Cart")).rejects.toThrow("There's no connection");
  expect(page.wire.hasUnsent).toBe(true);
  // the whole board comes once more, and then the same stroke can go again
  await vi.waitFor(() => {
    expect(page.heard.at(-1)).toMatchObject({ n: 1, text: "Home: screen\n" });
  });
  expect(page.lines).toEqual([false, true, false, true]);
  expect(await draws(page, "Cart")).toMatchObject({ n: 2 });
  expect(page.wire.hasUnsent).toBe(false);
  expect(page.all.slice(before).filter((seen) => seen.is !== "there")).toEqual([]);
});

it("says that a newer server has the board, and keeps for that one what it can't send", async () => {
  const page = open(ada);
  const there: Seen = { is: "there", title: "Shop", canDraw: true, canShare: true };
  await says(page, there);
  const newer = await otherServer(id, { isNewer: true });
  await newer.draw({ do: "add", box: { name: "Theirs", kind: "screen" } });
  // Somebody comes, and with that this server sees it
  const late = open(ben);
  await says(late, { ...there, canDraw: false, canShare: false });
  const isNewer = { isNewer: true };
  await vi.waitFor(() => {
    expect([page, late].map(({ heard }) => heard.at(-1))).toEqual([isNewer, isNewer]);
  });
  expect(late.heard).toHaveLength(1);
  // The line isn't broken, or they would read that there's no connection
  const isUp = [false, true];
  expect([page.lines, late.lines]).toEqual([isUp, isUp]);

  await expect(draws(page, "Home")).rejects.toMatchObject({ code: "CONFLICT" });
  expect(page.wire.hasUnsent).toBe(true);
  // It comes back by itself, and hears the same again
  await vi.waitFor(() => {
    expect(page.lines).toEqual([...isUp, ...isUp]);
  });
  expect(page.heard).toEqual([expect.objectContaining({ n: 0 }), isNewer, isNewer]);
  expect(page.all.at(-1)).toEqual(there);
  expect(page.wire.hasUnsent).toBe(true);
});

it("keeps nothing for a board that it can't come back to", async () => {
  const owner = app.as(user(ada)).boardService;
  await owner.setLevel({ id, userId: ben, level: "Moderate" });
  const page = open(ben);
  await says(page, { is: "there", title: "Shop", canDraw: true, canShare: false });
  page.connection.socket.io.engine.close();
  await owner.unshare({ id, userId: ben });
  // it was drawn while nobody could say no
  await expect(draws(page, "Home")).rejects.toThrow("There's no connection");
  expect(page.wire.hasUnsent).toBe(true);
  await says(page, { is: "not here" });
  expect(page.wire.hasUnsent).toBe(false);
  expect(await draws(page, "Home")).toEqual({ wrong: [expect.any(String)] });
  expect(page.wire.hasUnsent).toBe(false);
});

it("is over once somebody else has signed in", async () => {
  const page = open(ben);
  await says(page, { is: "there", title: "Shop", canDraw: false, canShare: false });
  page.connection.setAuth({ principal: user(ada) });
  await says(page, { is: "somebody else" });
});

it("hears nothing when it has gone before the server let it in", async () => {
  const other = open(ada);
  await says(other, { is: "there", title: "Shop", canDraw: true, canShare: true });
  const page = open(ada);
  // right after it has asked
  page.connection.onHello(page.close);
  await vi.waitFor(() => {
    expect(page.connection.getState().hello).not.toBeNull();
  });
  await draws(other, "Home");
  await vi.waitFor(() => {
    expect(other.heard).toHaveLength(2);
  });
  expect(page.heard).toEqual([]);
  expect(page.lines).toEqual([false]);
});
