// What the frame knows, against the real server: who is here, and their latest chats as those change.
import { createQuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { Frame } from "./frame";

let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

/** The frame for this user, or for nobody. */
function open(userId: string | null): Frame {
  const connection = createQuickdrawConnection({
    url: app.url,
    auth: userId === null ? undefined : { principal: user(userId) },
  });
  const frame = new Frame(connection);
  expect(frame.now).toMatchObject({ who: "connecting", chats: "loading" });
  connection.open();
  onTestFinished(() => {
    connection.close();
  });
  return frame;
}
const isReply = (one: unknown): one is (answer: object) => void => typeof one === "function";
const says = (frame: Frame, what: object): Promise<void> =>
  vi.waitFor(() => {
    expect(frame.now).toMatchObject(what);
  });
const titles = ({ now: { chats } }: Frame): unknown =>
  typeof chats === "string" ? chats : chats.map(({ title }) => title);

it("says that nobody is here", async () => {
  await says(open(null), { who: "nobody", isLost: false });
});

it("says who is here, and whether they have something to look after", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const ben = await createTestUser({ name: "Ben", serviceAccess: { chatService: "Admin" } });
  await says(open(ada.id), { who: { id: ada.id, name: "Ada", email: ada.email, isAdmin: false } });
  await says(open(ben.id), { who: { name: "Ben", isAdmin: true } });
});

it("says whose session it is before their name has come, and also when that never comes", async () => {
  const ada = await createTestUser({ name: "Ada" });
  await createTestChat({ title: "Garden", members: [{ userId: ada.id }] });
  const frame = open(ada.id);
  const first: unknown[] = [];
  frame.follow(({ me, who }) => {
    if (me !== undefined) first.push(who);
  });
  await says(frame, { me: ada.id, who: { name: "Ada" } });
  expect(first[0]).toBe("connecting");

  const server = { isAway: true };
  onTestFinished(() => {
    server.isAway = false;
  });
  app.server.io.on("connection", (socket) => {
    socket.use(([event, , reply], next) => {
      if (!server.isAway || event !== "qd:sub" || !isReply(reply)) next();
      else reply({ ok: false, e: { code: "INTERNAL", message: "The database is away" } });
    });
  });
  const other = open(ada.id);
  await says(other, { me: ada.id, who: { id: ada.id, name: "User" } });
  await vi.waitFor(() => {
    expect(titles(other)).toEqual(["Garden"]);
  });
});

it("says that nobody is here any more, once the server ends the session", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const frame = open(ada.id);
  await says(frame, { who: { name: "Ada" } });
  await app.as(user(ada.id)).userService.updateUser({ id: ada.id, data: { name: "Ada L" } });
  await says(frame, { who: { name: "Ada L" } });
  app.server.access.disconnectUser(ada.id);
  await says(frame, { me: undefined, who: "nobody" });
});

it("says that nobody is here until the same person is back, and nothing to another one", async () => {
  const [ada, ben] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const auth = { principal: user(ada.id) };
  const connection = createQuickdrawConnection({ url: app.url, auth });
  onTestFinished(() => {
    connection.close();
  });
  const frame = new Frame(connection);
  connection.open();
  await says(frame, { who: { name: "Ada" } });
  app.server.access.disconnectUser(ada.id);
  await says(frame, { who: "nobody" });

  /** What it says in between, as long as Ada isn't here. */
  const meanwhile = new Set<unknown>();
  frame.follow(({ me, who }) => {
    if (me !== ada.id) meanwhile.add(who);
  });
  connection.close();
  connection.open();
  await says(frame, { me: ada.id, who: { name: "Ada" } });
  app.server.access.disconnectUser(ada.id);
  await says(frame, { me: undefined, who: "nobody" });
  connection.close();
  connection.setAuth({ principal: user(ben.id) });
  connection.open();
  await vi.waitFor(() => {
    expect(connection.getState().hello?.userId).toBe(ben.id);
  });
  expect(frame.now).toMatchObject({ me: undefined, who: "nobody" });
  expect([...meanwhile]).toEqual(["nobody"]);
});

it("asks for no sign-in when the server speaks a newer protocol", async () => {
  const connection = createQuickdrawConnection({ url: app.url });
  connection.socket.auth = { qd: { protocol: 0, client: "0.0.0" } };
  onTestFinished(() => {
    connection.close();
  });
  const frame = new Frame(connection);
  connection.open();
  await says(frame, { who: "too old", isSlow: false });
});

it("has the three chats in which something was said last, live", async () => {
  const ada = await createTestUser({ name: "Ada" });
  const ids: string[] = [];
  for (const title of ["One", "Two", "Three", "Four"]) {
    const { id } = await createTestChat({ title, members: [{ userId: ada.id }] });
    ids.push(id);
  }
  const frame = open(ada.id);
  await vi.waitFor(() => {
    expect(titles(frame)).toEqual(["Four", "Three", "Two"]);
  });
  const { chatService, messageService } = app.as(user(ada.id));
  await messageService.postMessage({ chatId: ids[0] ?? "", text: "Hello?" });
  await chatService.updateTitle({ id: ids[3] ?? "", title: "The fourth" });
  await vi.waitFor(() => {
    expect(titles(frame)).toEqual(["One", "The fourth", "Three"]);
  });
});

it("tells whoever follows it, until they stop", () => {
  const frame = open(null);
  const told: boolean[] = [];
  const stop = frame.follow(({ isFolded }) => {
    told.push(isFolded);
  });
  frame.set({ isFolded: true });
  stop();
  frame.set({ isFolded: false });
  expect(told).toEqual([true]);
});
