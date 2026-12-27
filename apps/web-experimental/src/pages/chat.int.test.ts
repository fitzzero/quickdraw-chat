// One chat, against the real server: what comes in live, what one sends oneself, and whom it's for.
import {
  type QuickdrawConnection,
  createQuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { LiveChat, type Talk } from "./chat";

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
/** What this person's page says about a chat, now and later, and every way in which it has been. */
function watch(connection: QuickdrawConnection, id: string, me: string) {
  const all: Talk[] = [];
  const chat = new LiveChat(connection, { id, me }, (talk) => {
    all.push(talk);
  });
  onTestFinished(() => {
    chat.end();
  });
  return { all, now: (): Talk => all.at(-1) ?? {}, chat };
}
const wordsIn = ({ messages }: Talk): readonly string[] | undefined =>
  messages?.map(({ name, words }) => `${name}: ${words}`);
const says = (page: { readonly now: () => Talk }, ...lines: readonly string[]): Promise<void> =>
  vi.waitFor(() => {
    expect(wordsIn(page.now())).toEqual(lines);
  });

/** Ada and Ben in one chat, and Ada's page there. */
async function together() {
  const [ada, ben] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const { id } = await createTestChat({
    title: "Garden",
    members: [{ userId: ada.id }, { userId: ben.id }],
  });
  const connection = connect(ada.id);
  const page = watch(connection, id, ada.id);
  return { ada: ada.id, ben: ben.id, id, connection, page };
}
/** Messages of the past, one a minute until now. Nobody hears of them. */
async function before(chatId: string, userId: string, count: number): Promise<void> {
  const start = Date.now() - count * 60_000;
  await testPrisma.message.createMany({
    data: Array.from({ length: count }, (_, k) => ({
      ...{ chatId, userId, content: `Line ${String(k + 1)}` },
      createdAt: new Date(start + k * 60_000),
    })),
  });
}

it("is live: what others write, take back, and call it, and their names and faces", async () => {
  const { ada, ben, id, connection, page } = await together();
  expect(page.now()).toEqual({});
  connection.open();
  await says(page);
  expect(page.now()).toEqual({ title: "Garden", messages: [], coming: [], refused: [] });

  const bens = app.as(user(ben)).messageService;
  const { id: first } = await bens.postMessage({ chatId: id, content: "Who brings lamps?" });
  await bens.postMessage({ chatId: id, content: "And a table?" });
  await says(page, "Ben: Who brings lamps?", "Ben: And a table?");
  expect(page.now().messages?.map(({ by }) => by)).toEqual([ben, ben]);
  expect(page.now().messages?.[0]?.at).toBeInstanceOf(Date);

  await bens.deleteMessage({ id: first });
  await says(page, "Ben: And a table?");
  await app.as(user(ada)).chatService.updateTitle({ id, title: "Lake" });
  expect(page.now().messages?.[0]?.face).toBeNull();
  const { userService } = app.as(user(ben));
  await userService.updateUser({ id: ben, data: { name: "Benjamin" } });
  await says(page, "Benjamin: And a table?");
  const image = "https://example.com/benjamin.png";
  await userService.updateUser({ id: ben, data: { image } });
  await vi.waitFor(() => {
    expect(page.now()).toMatchObject({ title: "Lake", messages: [{ face: image }] });
  });
});

it("begins with the newest fifty, and has the fifty before them when asked, once", async () => {
  const { ben, id, connection, page } = await together();
  await before(id, ben, 120);
  connection.open();
  const lines = (from: number): readonly string[] =>
    Array.from({ length: 121 - from }, (_, k) => `Ben: Line ${String(from + k)}`);
  await says(page, ...lines(71));
  expect(page.now().older).toBe("there");
  // The second press comes before the answer to the first one
  page.chat.older();
  page.chat.older();
  await says(page, ...lines(21));
  expect(page.all.map(({ older }) => older)).toContain("on their way");
  expect(page.now().older).toBe("there");
  page.chat.older();
  await says(page, ...lines(1));
  expect(page.now().older).toBeUndefined();
});

/** What each message says, and before that who it's from where the page says so. */
const faces = ({ messages }: Talk): readonly string[] | undefined =>
  messages?.map(({ name, words, isFirst }) => (isFirst ? `${name}: ${words}` : words));

it("says once who writes, for as long as they go on within five minutes and on the same day", async () => {
  const { ada, ben, id, connection, page } = await together();
  const evening = (minute: number): Date => new Date(2026, 0, 5, 23, minute);
  await testPrisma.message.createMany({
    data: (
      [
        [ben, 30, "one"],
        [ben, 34, "two"],
        [ben, 38, "three"],
        [ben, 43, "after a pause"],
        [ada, 44, "between"],
        [ben, 45, "again"],
        [ben, 59, "late"],
        [ben, 61, "the next day"],
      ] as const
    ).map(([userId, minute, content]) => ({
      ...{ chatId: id, userId, content, createdAt: evening(minute) },
    })),
  });
  connection.open();
  await vi.waitFor(() => {
    expect(faces(page.now())).toEqual([
      ...["Ben: one", "two", "three", "Ben: after a pause"],
      ...["Ada: between", "Ben: again", "Ben: late", "Ben: the next day"],
    ]);
  });
});

it("says it at another message once older ones come in above, or the first one is gone", async () => {
  const { ada, ben, id, connection, page } = await together();
  await before(id, ben, 60);
  connection.open();
  await vi.waitFor(() => {
    expect(faces(page.now())?.slice(0, 2)).toEqual(["Ben: Line 11", "Line 12"]);
  });
  page.chat.older();
  await vi.waitFor(() => {
    expect(faces(page.now())?.slice(0, 2)).toEqual(["Ben: Line 1", "Line 2"]);
  });
  expect(faces(page.now())?.slice(9, 12)).toEqual(["Line 10", "Line 11", "Line 12"]);
  const first = page.now().messages?.[0]?.id ?? "";
  await app.as(user(ada)).messageService.deleteMessage({ id: first });
  await vi.waitFor(() => {
    expect(faces(page.now())?.slice(0, 2)).toEqual(["Ben: Line 2", "Line 3"]);
  });
});

it("says it of what I send already while it's on its way", async () => {
  const { id, connection, page } = await together();
  connection.open();
  await says(page);
  for (const [k, words] of ["one", "two"].entries()) {
    page.chat.send(words);
    const [coming] = page.now().coming ?? [];
    expect(coming).toMatchObject({ words, isFirst: k === 0 });
    await vi.waitFor(() => {
      expect(page.now().messages).toHaveLength(k + 1);
    });
    expect(page.now().messages?.at(-1)).toMatchObject({ words, isFirst: k === 0 });
  }
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(2);
});

it("leaves a message as it is while others come, so that a page draws only what is new", async () => {
  const { ben, id, connection, page } = await together();
  await before(id, ben, 3);
  connection.open();
  await says(page, "Ben: Line 1", "Ben: Line 2", "Ben: Line 3");
  const was = page.now().messages ?? [];
  await app.as(user(ben)).messageService.postMessage({ chatId: id, content: "Line 4" });
  await says(page, "Ben: Line 1", "Ben: Line 2", "Ben: Line 3", "Ben: Line 4");
  for (const [k, message] of was.entries()) expect(page.now().messages?.[k]).toBe(message);
});

it("has what I send at once, and the server's own in its place, never twice and never without it", async () => {
  const { ada, id, connection, page } = await together();
  connection.open();
  await says(page);
  page.chat.send("I do");
  expect(page.now().coming).toMatchObject([{ by: ada, words: "I do" }]);
  const since = page.all.length - 1;
  await says(page, "Ada: I do");
  expect(page.now().coming).toEqual([]);
  const all = page.all.slice(since).map(({ messages = [], coming = [] }) => {
    const [one, ...others] = [...messages, ...coming];
    expect(others).toEqual([]);
    return one?.id;
  });
  expect(new Set(all)).toEqual(new Set([page.now().messages?.[0]?.id]));
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
});

const isReply = (one: unknown): one is (answer: object) => void => typeof one === "function";
/** The server refuses the next of these, or all of them until `mend` is called. */
function refuse(isMeant: (event: string, envelope: unknown) => boolean, code = "INTERNAL") {
  const server = { isBusy: true };
  app.server.io.on("connection", (socket) => {
    socket.use(([event, envelope, reply], next) => {
      if (!server.isBusy || !isReply(reply) || !isMeant(String(event), envelope)) next();
      else reply({ ok: false, e: { code, message: "No" } });
    });
  });
  return {
    mend: (): void => {
      server.isBusy = false;
    },
  };
}

it("keeps what the server refuses, and why, until I send it again or let it go", async () => {
  const { id, connection, page } = await together();
  const { mend } = refuse((_, envelope) => JSON.stringify(envelope).includes("postMessage"));
  connection.open();
  await says(page);
  page.chat.send("I do");
  page.chat.send("Never mind");
  await vi.waitFor(() => {
    expect(page.now().refused).toMatchObject([
      { words: "I do", error: { code: "INTERNAL" } },
      { words: "Never mind" },
    ]);
  });
  expect(page.now()).toMatchObject({ messages: [], coming: [] });
  const [first, second] = page.now().refused ?? [];
  mend();
  page.chat.dismiss(second?.id ?? "");
  expect(page.now().refused).toEqual([first]);
  page.chat.retry(first?.id ?? "");
  expect(page.now()).toMatchObject({ coming: [{ words: "I do" }], refused: [] });
  await says(page, "Ada: I do");
  expect(page.now()).toMatchObject({ coming: [], refused: [] });
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
});

it("writes nothing twice when only the answer was lost", async () => {
  const { ada, id: chatId, connection, page } = await together();
  const { mend } = refuse((_, envelope) => JSON.stringify(envelope).includes("postMessage"));
  connection.open();
  await says(page);
  page.chat.send("I do");
  await vi.waitFor(() => {
    expect(page.now().refused).toHaveLength(1);
  });
  // The server has it, and nobody has heard of it
  const [{ id } = { id: "" }] = page.now().refused ?? [];
  await testPrisma.message.create({ data: { id, chatId, userId: ada, content: "I do" } });
  mend();
  page.chat.retry(id);
  expect(page.now()).toMatchObject({ coming: [{ id, words: "I do" }], refused: [] });
  await vi.waitFor(() => {
    expect(page.now()).toMatchObject({ coming: [], refused: [] });
  });
  expect(await testPrisma.message.findMany({ where: { chatId } })).toHaveLength(1);
  page.chat.again();
  await says(page, "Ada: I do");
});

it("doesn't say that a message wasn't sent once it's there", async () => {
  const { id, connection, page } = await together();
  app.server.io.on("connection", (socket) => {
    socket.use((packet, next) => {
      const reply: unknown = packet[2];
      if (isReply(reply) && JSON.stringify(packet[1]).includes("postMessage")) {
        reply({ ok: false, e: { code: "TIMEOUT", message: "No" } });
        packet[2] = () => undefined;
        // It gets there a moment later
        setTimeout(next, 100);
      } else next();
    });
  });
  connection.open();
  await says(page);
  page.chat.send("I do");
  await vi.waitFor(() => {
    expect(page.now().refused).toMatchObject([{ words: "I do", error: { code: "TIMEOUT" } }]);
  });
  await says(page, "Ada: I do");
  expect(page.now()).toMatchObject({ coming: [], refused: [] });
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
});

it("shows nothing of a chat that isn't mine, or any more, and says when it was deleted", async () => {
  const { ada, ben, id, connection, page } = await together();
  connection.open();
  await says(page);
  const { id: secret } = await createTestChat({ title: "Secret", members: [{ userId: ben }] });
  const other = watch(connection, secret, ada);
  await vi.waitFor(() => {
    expect(other.now()).toEqual({ closed: "not mine" });
  });
  // One that was never there says the same
  const nowhere = watch(connection, "cm0000000000000000000000", ada);
  await vi.waitFor(() => {
    expect(nowhere.now()).toEqual({ closed: "not mine" });
  });

  const { id: plans } = await createTestChat({
    title: "Plans",
    members: [{ userId: ben }, { userId: ada }],
  });
  const shared = watch(connection, plans, ada);
  await says(shared);
  await app.as(user(ben)).chatService.removeUser({ id: plans, userId: ada });
  await vi.waitFor(() => {
    expect(shared.now()).toEqual({ closed: "not mine" });
  });
  await app.as(user(ada)).chatService.deleteChat({ id });
  await vi.waitFor(() => {
    expect(page.now()).toEqual({ closed: "deleted" });
  });
});

it.each([
  ["the chat", "qd:sub"],
  ["its messages", "qd:col:sub"],
])("says when %s didn't load, and has it once it does", async (_, refused) => {
  const { ben, id, connection, page } = await together();
  await before(id, ben, 1);
  const { mend } = refuse((event) => event === refused, "TIMEOUT");
  connection.open();
  await vi.waitFor(() => {
    expect(page.now()).toMatchObject({ error: { code: "TIMEOUT" } });
  });
  expect(page.now().messages).toBeUndefined();
  mend();
  page.chat.again();
  await says(page, "Ben: Line 1");
  expect(page.now()).toMatchObject({ title: "Garden" });
  expect(page.now().error).toBeUndefined();
});
