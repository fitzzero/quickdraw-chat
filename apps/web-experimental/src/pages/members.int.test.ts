// Who's in a chat, against the real server: as they come and go, and what each of them may do.
import { expect, it, onTestFinished, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { user } from "../../../api/src/__tests__/utils/app";
import { app, between, calls, connect, refuse } from "./chat-fixture";
import { type Company, LiveMembers, deleteChat, invite, takeOut } from "./members";

/** What this person's page says about a chat, now and later. */
function watch(id: string, me: string, connection = connect(me)) {
  connection.open();
  const now: { company: Company } = { company: { canChange: false, canDelete: false } };
  const live = new LiveMembers(connection, { id, me }, (company) => {
    now.company = company;
  });
  live.start();
  onTestFinished(() => {
    live.end();
  });
  return { now, connection, live };
}
type Page = ReturnType<typeof watch>;
/** Each name with what they may do, and whether I may take them out. */
const says = ({ now }: Page, ...lines: readonly string[]): Promise<void> =>
  vi.waitFor(() => {
    const all = now.company.members?.map(
      ({ name, level, canGo }) => `${name}, ${level}${canGo ? ", can go" : ""}`,
    );
    expect(all).toEqual(lines);
  });

/** Ada looks after the chat, Mo moderates it, and Ben and Cleo are in it. */
async function together() {
  const make = async (name: string): Promise<string> => (await createTestUser({ name })).id;
  const [ada, mo, ben, cleo] = [
    await make("Ada"),
    await make("Mo"),
    await make("Ben"),
    await make("Cleo"),
  ];
  const members = [
    { userId: ada },
    { userId: mo, level: "Moderate" as const },
    { userId: ben },
    { userId: cleo },
  ];
  const { id } = await createTestChat({ title: "Garden", members });
  return { id, ada, mo, ben, cleo };
}

it("says who's there, and to each of them what they may do", async () => {
  const { id, ada, mo, ben } = await together();
  const [adas, mos, bens] = [watch(id, ada), watch(id, mo), watch(id, ben)];
  await says(adas, "Ada, Admin", "Mo, Moderate, can go", "Ben, Read, can go", "Cleo, Read, can go");
  await says(mos, "Ada, Admin", "Mo, Moderate", "Ben, Read, can go", "Cleo, Read, can go");
  await says(bens, "Ada, Admin", "Mo, Moderate", "Ben, Read", "Cleo, Read");
  expect(adas.now.company).toMatchObject({ canChange: true, canDelete: true });
  expect(mos.now.company).toMatchObject({ canChange: true, canDelete: false });
  expect(bens.now.company).toMatchObject({ canChange: false, canDelete: false });
});

it("knows whoever looks after all chats, and never lets the last admin go", async () => {
  const { id, ada } = await together();
  const { id: root } = await createTestUser({ serviceAccess: { chatService: "Admin" } });
  const page = watch(id, root);
  await says(page, "Ada, Admin", "Mo, Moderate, can go", "Ben, Read, can go", "Cleo, Read, can go");
  expect(page.now.company).toMatchObject({ canChange: true, canDelete: true });
  const { id: eve } = await createTestUser({ name: "Eve" });
  await app.as(user(ada)).chatService.inviteUser({ id, userId: eve, level: "Admin" });
  await says(
    page,
    ...["Ada, Admin, can go", "Mo, Moderate, can go", "Ben, Read, can go", "Cleo, Read, can go"],
    "Eve, Admin, can go",
  );
});

it("changes the moment somebody comes or goes, may do more, or is called otherwise", async () => {
  const { id, ada, mo, ben, cleo } = await together();
  const page = watch(id, ben);
  await says(page, "Ada, Admin", "Mo, Moderate", "Ben, Read", "Cleo, Read");
  const { chatService, userService } = app.as(user(ada));
  await chatService.inviteUser({ id, userId: ben, level: "Moderate" });
  await says(page, "Ada, Admin", "Mo, Moderate", "Ben, Moderate", "Cleo, Read, can go");
  expect(page.now.company.canChange).toBe(true);
  await userService.updateUser({ id: ada, data: { name: "Ada L" } });
  await takeOut(page.connection, id, cleo);
  await chatService.removeUser({ id, userId: mo });
  await says(page, "Ada L, Admin", "Ben, Moderate");
});

it("invites by name, and says why somebody can't come", async () => {
  const { id, mo } = await together();
  await createTestUser({ name: "Dan" });
  const page = watch(id, mo);
  expect(await invite(page.connection, id, "Nobody Here")).toBe("user_not_found");
  expect(await invite(page.connection, id, "Ben")).toBe("already_member");
  expect(await invite(page.connection, id, "Dan")).toBeUndefined();
  await says(
    page,
    ...["Ada, Admin", "Mo, Moderate", "Ben, Read, can go", "Cleo, Read, can go"],
    "Dan, Read, can go",
  );
});

it("leaves the last word to the server", async () => {
  const { id, ada, mo, ben } = await together();
  const { connection } = watch(id, ben);
  for (const refused of [
    () => takeOut(connection, id, mo),
    () => deleteChat(connection, id),
    () => invite(connection, id, "Ada"),
  ]) {
    await expect(refused()).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  await deleteChat(watch(id, ada).connection, id);
  expect(await testPrisma.chat.findUnique({ where: { id } })).toBeNull();
});

it("keeps what the server has told by itself, when the answer to a question is older", async () => {
  const { id, ada, ben, cleo } = await together();
  const held: (() => void)[] = [];
  between((asked) => {
    if (calls(asked, "getChatMembers")) {
      asked.pass((answer) => {
        held.push(() => {
          asked.answer(answer);
        });
      });
    } else asked.pass();
  });
  const page = watch(id, ben);
  await vi.waitFor(() => {
    expect(held).toHaveLength(1);
  });
  expect(page.now.company.members).toBeUndefined();
  await app.as(user(ada)).chatService.removeUser({ id, userId: cleo });
  await says(page, "Ada, Admin", "Mo, Moderate", "Ben, Read");
  for (const letGo of held) letGo();
  await app.as(user(ada)).userService.updateUser({ id: ada, data: { name: "Ada L" } });
  await says(page, "Ada L, Admin", "Mo, Moderate", "Ben, Read");
});

/** Ben is in another chat as well, and both of his pages have one line to the server. */
async function inTwo() {
  const all = await together();
  const members = [{ userId: all.ada }, { userId: all.ben }];
  const { id: other } = await createTestChat({ title: "Lake", members });
  return { ...all, other };
}
it("is live again for whoever comes back from another chat, and has who was there before", async () => {
  const { id, other, ada, mo, ben } = await inTwo();
  const page = watch(id, ben);
  await says(page, "Ada, Admin", "Mo, Moderate", "Ben, Read", "Cleo, Read");
  page.live.rest();
  const second = watch(other, ben, page.connection);
  await says(second, "Ada, Admin", "Ben, Read");
  second.live.rest();
  const { chatService } = app.as(user(ada));
  await chatService.removeUser({ id, userId: mo });
  page.live.start();
  expect(page.now.company.members).toHaveLength(4);
  await says(page, "Ada, Admin", "Ben, Read", "Cleo, Read");
  await chatService.inviteUser({ id, userId: ben, level: "Moderate" });
  await says(page, "Ada, Admin", "Ben, Moderate", "Cleo, Read, can go");
});

it("stays live when the server hears of the chat before it last", async () => {
  const { id, other, ada, ben } = await inTwo();
  const line = { count: 0, held: [] as (() => void)[] };
  between((asked) => {
    const isAbout = (chat: string): boolean => calls(asked, "getChatMembers") && calls(asked, chat);
    if (isAbout(other)) line.held.push(asked.pass);
    else if (isAbout(id)) {
      asked.pass((answer) => {
        line.count += 1;
        asked.answer(answer);
      });
    } else asked.pass();
  });
  const answers = (count: number): Promise<void> =>
    vi.waitFor(() => {
      expect(line.count).toBe(count);
    });
  const before = watch(other, ben);
  await vi.waitFor(() => {
    expect(line.held).toHaveLength(1);
  });
  before.live.rest();
  const page = watch(id, ben, before.connection);
  await answers(1);
  for (const letGo of line.held) letGo();
  await answers(2);
  await app.as(user(ada)).chatService.inviteUser({ id, userId: ben, level: "Moderate" });
  await says(page, "Ada, Admin", "Mo, Moderate", "Ben, Moderate", "Cleo, Read, can go");
});

it("says that a later answer has failed, beside those who were there", async () => {
  const { id, ben } = await together();
  const server = { isBusy: false };
  refuse((asked) => server.isBusy && calls(asked, "getChatMembers"));
  const page = watch(id, ben);
  await says(page, "Ada, Admin", "Mo, Moderate", "Ben, Read", "Cleo, Read");
  server.isBusy = true;
  page.live.again();
  await vi.waitFor(() => {
    expect(page.now.company.error).toMatchObject({ code: "INTERNAL" });
  });
  expect(page.now.company.members).toHaveLength(4);
  server.isBusy = false;
  page.live.again();
  await vi.waitFor(() => {
    expect(page.now.company.error).toBeUndefined();
  });
});
