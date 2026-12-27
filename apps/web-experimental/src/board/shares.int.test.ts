// Who may come to a board, and how somebody lets others in, against the real server.
import {
  type QuickdrawConnection,
  callData,
  createQuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import { testPrisma } from "@project/db/testing";
import { afterAll, beforeAll, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { type AtDoor, waitAt } from "./door";
import { type Person, Shares } from "./shares";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

/** Ada's board, on which Ben may draw, and Cleo may look. */
let [ada, ben, cleo, id] = ["", "", "", ""];
beforeEach(async () => {
  ada = (await createTestUser({ name: "Ada" })).id;
  ben = (await createTestUser({ name: "Ben" })).id;
  cleo = (await createTestUser({ name: "Cleo" })).id;
  const acl = [
    { userId: ben, level: "Moderate" },
    { userId: cleo, level: "Read" },
  ];
  ({ id } = await testPrisma.board.create({ data: { title: "Shop", ownerId: ada, acl } }));
});

function connect(userId: string) {
  const connection = createQuickdrawConnection({
    url: app.url,
    auth: { principal: user(userId) },
    socketOptions: { reconnectionDelay: 20, reconnectionDelayMax: 50 },
  });
  connection.open();
  onTestFinished(() => {
    connection.close();
  });
  return connection;
}

/** Everything that the server has sent before has arrived, because a connection keeps its order. */
const hasHeard = (connection: QuickdrawConnection) =>
  callData(connection, { service: "boardService", method: "list", kind: "query", input: {} });

/** Opens the panel as somebody. */
function open(userId: string) {
  const shares = new Shares(connect(userId), id);
  const all: (readonly Person[])[] = [];
  const stop = shares.follow((people) => {
    all.push(people);
  });
  onTestFinished(stop);
  const says = (...people: (readonly [name: string, may: string, is: string])[]) =>
    vi.waitFor(() => {
      expect(all.at(-1)?.map(({ name, may, is }) => [name, may, is])).toEqual(people);
    });
  return { shares, all, says, stop };
}

it("shows who may come, the owner first, and every change at once", async () => {
  const { shares, all, says } = open(ada);
  const owner = ["Ada", "share", "owner"] as const;
  await says(owner, ["Ben", "draw", "guest"], ["Cleo", "look", "guest"]);
  // nobody is shown before all of them have their names
  expect(all[0]?.map(({ name }) => name)).toEqual(["Ada", "Ben", "Cleo"]);

  await createTestUser({ name: "Dan" });
  await shares.add("dan");
  await says(owner, ["Ben", "draw", "guest"], ["Cleo", "look", "guest"], ["Dan", "draw", "guest"]);
  await shares.change(ben, "look");
  await shares.change(cleo, "draw");
  await says(owner, ["Ben", "look", "guest"], ["Cleo", "draw", "guest"], ["Dan", "draw", "guest"]);
  const [, before] = all.at(-1) ?? [];
  await shares.takeOff(cleo);
  await says(owner, ["Ben", "look", "guest"], ["Dan", "draw", "guest"]);
  // whoever says the same is the same, so nothing on the page moves
  expect(all.at(-1)?.[1]).toBe(before);
  await app.as(user(ben)).userService.updateUser({ id: ben, data: { name: "Benno" } });
  await says(owner, ["Benno", "look", "guest"], ["Dan", "draw", "guest"]);

  await expect(shares.add("Nobody")).rejects.toMatchObject({ code: "NOT_FOUND" });
  await expect(shares.add("Ada")).rejects.toThrow("That's you");
});

it("is there for whoever may share the board, and changes nothing about them", async () => {
  await app.as(user(ada)).boardService.setLevel({ id, userId: cleo, level: "Admin" });
  const { says, shares, stop, all } = open(cleo);
  const owner = ["Ada", "share", "owner"] as const;
  await says(owner, ["Ben", "draw", "guest"], ["Cleo", "share", "me"]);
  stop();
  const { length } = all;
  await shares.takeOff(ben);
  await expect(shares.change(ada, "look")).rejects.toMatchObject({ code: "CONFLICT" });
  expect(all).toHaveLength(length);
});

/** Somebody comes to the closed door of the board, once the server has said that it's closed. */
async function comeTo(connection: QuickdrawConnection) {
  await hasHeard(connection);
  const said: AtDoor[] = [];
  const opened = vi.fn<() => void>();
  const leave = waitAt(connection, id, {
    onOpen: opened,
    show: (now) => {
      said.push(now);
    },
  });
  onTestFinished(leave);
  return { leave, said, opened };
}
const newcomer = async () => (await createTestUser({ name: "Dan" })).id;

it("opens the door once, as soon as somebody has shared the board", async () => {
  const { boardService } = app.as(user(ada));
  const dan = await newcomer();
  const { id: other } = await boardService.create({ title: "Plants" });
  const connection = connect(dan);
  const { opened, said } = await comeTo(connection);
  await boardService.share({ id: other, userId: dan, level: "Moderate" });
  await hasHeard(connection);
  expect(opened).not.toHaveBeenCalled();
  await boardService.share({ id, userId: dan, level: "Read" });
  await vi.waitFor(() => {
    expect(opened).toHaveBeenCalledOnce();
  });
  await boardService.setLevel({ id, userId: dan, level: "Moderate" });
  await hasHeard(connection);
  expect(opened).toHaveBeenCalledOnce();
  expect(said).toEqual(["closed"]);
});

it("opens it also when that happened before, or without a connection", async () => {
  const dan = await newcomer();
  const connection = connect(dan);
  const [one, gone] = [await comeTo(connection), await comeTo(connection)];
  gone.leave();
  await hasHeard(connection);
  connection.close();
  await app.as(user(ada)).boardService.share({ id, userId: dan, level: "Read" });
  connection.open();
  await vi.waitFor(() => {
    expect(one.opened).toHaveBeenCalledOnce();
  });
  const late = await comeTo(connection);
  await vi.waitFor(() => {
    expect(late.opened).toHaveBeenCalledOnce();
  });
  expect(gone.opened).not.toHaveBeenCalled();
});

it("says at the door when one has to sign in again", async () => {
  const dan = await newcomer();
  const { said, opened } = await comeTo(connect(dan));
  app.server.access.disconnectUser(dan);
  await vi.waitFor(() => {
    expect(said).toEqual(["closed", "signed out"]);
  });
  expect(opened).not.toHaveBeenCalled();
});
