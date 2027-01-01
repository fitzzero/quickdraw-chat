// One chat, against the real server: what comes in live, and whom it's for.
import { expect, it, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { user } from "../../../api/src/__tests__/utils/app";
import type { Talk } from "./chat";
import { app, before, between, calls, refuse, says, together, watch } from "./chat-fixture";

it("is live: what others write, take back, and call it, and their names and faces", async () => {
  const { ada, ben, id, connection, page } = await together();
  expect(page.now()).toEqual({});
  connection.open();
  await says(page);
  expect(page.now()).toEqual({ title: "Garden", messages: [], coming: [], refused: [] });

  const bens = app.as(user(ben)).messageService;
  const { id: first } = await bens.postMessage({ chatId: id, text: "Who brings lamps?" });
  await bens.postMessage({ chatId: id, text: "And a table?" });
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
    ).map(([authorId, minute, text]) => ({
      ...{ chatId: id, authorId, text, createdAt: evening(minute) },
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
  // All on one day: after midnight, the page would say again who writes
  await before(id, ben, 60, new Date(2026, 0, 5, 14, 0).getTime());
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

it("leaves a message as it is while others come, so that a page draws only what is new", async () => {
  const { ben, id, connection, page } = await together();
  await before(id, ben, 3);
  connection.open();
  await says(page, "Ben: Line 1", "Ben: Line 2", "Ben: Line 3");
  const was = page.now().messages ?? [];
  await app.as(user(ben)).messageService.postMessage({ chatId: id, text: "Line 4" });
  await says(page, "Ben: Line 1", "Ben: Line 2", "Ben: Line 3", "Ben: Line 4");
  for (const [k, message] of was.entries()) expect(page.now().messages?.[k]).toBe(message);
});

/** What nobody holds any more is gone by then. */
const nextTick = (): Promise<void> =>
  new Promise((go) => {
    setTimeout(go);
  });
it("has all of it at once for whoever comes back, with the news in it", async () => {
  const { ada, ben, id, connection, page } = await together();
  await before(id, ben, 120);
  const asked: string[] = [];
  between((one) => {
    asked.push(one.event);
    one.pass();
  });
  connection.open();
  const has = (seen: typeof page, count: number): Promise<void> =>
    vi.waitFor(() => {
      expect(seen.now().messages).toHaveLength(count);
    });
  await has(page, 50);
  page.chat.older();
  await has(page, 100);
  page.chat.rest();
  const [told, questions] = [page.all.length, asked.length];
  await nextTick();
  // Somebody who looks at the same chat knows when the news have come
  const other = watch(connection, id, ada);
  await app.as(user(ben)).messageService.postMessage({ chatId: id, text: "News" });
  await has(other, 101);
  expect(page.all).toHaveLength(told);
  page.come();
  expect(page.now().messages).toHaveLength(101);
  expect(page.now().messages?.at(-1)).toMatchObject({ words: "News" });
  expect(asked).toHaveLength(questions);

  // When it has ended, it begins as at the first time
  other.chat.end();
  page.chat.end();
  await nextTick();
  page.come();
  expect(page.now().messages).toBeUndefined();
  await has(page, 50);
});

it("is there for whoever was taken out and invited again while nobody looked at it", async () => {
  const { ada, ben, id, connection, page } = await together();
  connection.open();
  await says(page);
  page.chat.rest();
  await app.as(user(ada)).chatService.inviteUser({ id, userId: ben, level: "Admin" });
  const { chatService, messageService } = app.as(user(ben));
  await chatService.removeUser({ id, userId: ada });
  await vi.waitFor(() => {
    expect(page.chat.isWell).toBe(false);
  });
  await chatService.inviteUser({ id, userId: ada, level: "Read" });
  await messageService.postMessage({ chatId: id, text: "Welcome back" });
  page.come();
  // One doesn't read that it's not there, not even for a moment
  expect(page.now()).toEqual({});
  await says(page, "Ben: Welcome back");
});

it("shows a new name at once, and the old one again when the server refuses", async () => {
  const { ada, ben, id, connection, page } = await together();
  const { mend } = refuse((asked) => calls(asked, "updateTitle"));
  connection.open();
  await says(page);
  const refused = page.chat.rename("Lake");
  expect(page.now().title).toBe("Lake");
  await expect(refused).rejects.toMatchObject({ code: "INTERNAL" });
  expect(page.now().title).toBe("Garden");

  mend();
  const since = page.all.length;
  await page.chat.rename("Lake");
  expect(await testPrisma.chat.findUnique({ where: { id } })).toMatchObject({ title: "Lake" });
  // Somebody else gives it another one after that, and mine doesn't stand in its way
  await app.as(user(ada)).chatService.inviteUser({ id, userId: ben, level: "Moderate" });
  await app.as(user(ben)).chatService.updateTitle({ id, title: "Wood" });
  await vi.waitFor(() => {
    expect(page.now().title).toBe("Wood");
  });
  const names = page.all.slice(since).map(({ title }) => title);
  expect(names.filter((name, k) => name !== names[k - 1])).toEqual(["Lake", "Wood"]);
});

it("shows the name that somebody else gives the chat right after me", async () => {
  const { ada, ben, id, connection, page } = await together();
  await app.as(user(ada)).chatService.inviteUser({ id, userId: ben, level: "Moderate" });
  // The server takes mine and then the other one, and the page only hears of the second
  between((asked) => {
    if (calls(asked, "updateTitle")) asked.answer({ ok: true, d: { id } });
    else asked.pass();
  });
  connection.open();
  await says(page);
  await page.chat.rename("Lake");
  expect(page.now().title).toBe("Lake");
  await app.as(user(ben)).chatService.updateTitle({ id, title: "Wood" });
  await vi.waitFor(() => {
    expect(page.now().title).toBe("Wood");
  });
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
  const { mend } = refuse(({ event }) => event === refused, "TIMEOUT");
  connection.open();
  await vi.waitFor(() => {
    expect(page.now()).toMatchObject({ error: { code: "TIMEOUT" } });
  });
  expect(page.now().messages).toBeUndefined();
  expect(page.chat.isWell).toBe(false);
  mend();
  page.chat.again();
  await says(page, "Ben: Line 1");
  expect(page.now()).toMatchObject({ title: "Garden" });
  expect(page.now().error).toBeUndefined();
  expect(page.chat.isWell).toBe(true);
});
