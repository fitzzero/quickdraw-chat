// All chats of somebody, against the real server: as they change, and beside the sidebar.
import {
  type QuickdrawConnection,
  createQuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { type Chats, makeChat, watchChats } from "./chats";
import { Frame } from "./frame";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

function connect(userId: string): QuickdrawConnection {
  const connection = createQuickdrawConnection({
    url: app.url,
    auth: { principal: user(userId) },
  });
  onTestFinished(() => {
    connection.close();
  });
  return connection;
}
/** What this person's page says about their chats, now and later. */
function watch(connection: QuickdrawConnection, userId: string) {
  const now: { chats: Chats } = { chats: {} };
  const held = watchChats(connection, userId, (chats) => {
    now.chats = chats;
  });
  onTestFinished(held.end);
  return { now, again: held.again };
}
const says = (now: { readonly chats: Chats }, ...rows: readonly string[]): Promise<void> =>
  vi.waitFor(() => {
    const all = now.chats.all?.map(({ title, members }) => `${title}, ${String(members)}`);
    expect(all).toEqual(rows);
  });

it("has the one with the newest message first, and changes by itself", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const ben = await createTestUser({ name: "Ben" });
  const members = [{ userId: ada.id }];
  const { id } = await createTestChat({ title: "Garden", members });
  await createTestChat({ title: "Books", members });
  const connection = connect(ada.id);
  const { now } = watch(connection, ada.id);
  expect(now.chats).toEqual({});
  connection.open();
  await says(now, "Books, 1", "Garden, 1");
  expect(now.chats.all?.map(({ last }) => last)).toEqual([undefined, undefined]);

  // Somebody invites them, and somebody writes
  const { chatService } = app.as(user(ben.id));
  const invited = await chatService.createChat({ title: "Lake" });
  await chatService.inviteUser({ id: invited.id, userId: ada.id, level: "Read" });
  await says(now, "Lake, 2", "Books, 1", "Garden, 1");
  await app.as(user(ada.id)).messageService.postMessage({ chatId: id, content: "Roses?" });
  await says(now, "Garden, 1", "Lake, 2", "Books, 1");
  expect(now.chats.all?.[0]?.last).toBeInstanceOf(Date);

  // And one of one's own
  const mine = await makeChat(connection, "Weekend");
  await says(now, "Weekend, 1", "Garden, 1", "Lake, 2", "Books, 1");
  expect(now.chats.all?.[0]?.id).toBe(mine);
});

it("asks the server once for the sidebar and for the page", async () => {
  const ada = await createTestUser({ name: "Ada" });
  await createTestChat({ title: "Garden", members: [{ userId: ada.id }] });
  const connection = connect(ada.id);
  const asked: unknown[] = [];
  connection.socket.onAnyOutgoing((event: string, payload: unknown) => {
    if (JSON.stringify(payload).includes("myChats")) asked.push(event);
  });
  const frame = new Frame(connection);
  connection.open();
  await vi.waitFor(() => {
    expect(frame.now.chats).toMatchObject([{ title: "Garden" }]);
  });
  const { now } = watch(connection, ada.id);
  expect(now.chats.all).toHaveLength(1);
  expect(asked).toHaveLength(1);
});

it("has all of them, however many there are", async () => {
  const ada = await createTestUser({ name: "Ada" });
  for (let number = 1; number <= 60; number += 1) {
    await createTestChat({ title: `Talk ${String(number)}`, members: [{ userId: ada.id }] });
  }
  const connection = connect(ada.id);
  const { now } = watch(connection, ada.id);
  connection.open();
  await vi.waitFor(() => {
    expect(now.chats.all?.map(({ title }) => title)).toHaveLength(60);
  });
  expect(now.chats.all?.at(-1)?.title).toBe("Talk 1");
});

const isReply = (one: unknown): one is (answer: object) => void => typeof one === "function";
it("says when they didn't load, and has them once they do", async () => {
  const ada = await createTestUser({ name: "Ada" });
  await createTestChat({ title: "Garden", members: [{ userId: ada.id }] });
  const server = { isAway: true };
  app.server.io.on("connection", (socket) => {
    socket.use(([event, , reply], next) => {
      if (!server.isAway || event === "qd:call" || !isReply(reply)) next();
      else reply({ ok: false, e: { code: "TIMEOUT", message: "The database is away" } });
    });
  });
  const connection = connect(ada.id);
  const { now, again } = watch(connection, ada.id);
  connection.open();
  await vi.waitFor(() => {
    expect(now.chats).toMatchObject({ error: { code: "TIMEOUT" } });
  });
  server.isAway = false;
  again();
  await says(now, "Garden, 1");
});
