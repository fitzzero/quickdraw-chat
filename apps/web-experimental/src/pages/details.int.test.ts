// What stands beside a chat, against the real server: what one does there, and what becomes of it when
// one has gone on by the time of the answer.
import { expect, it, onTestFinished, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { between, calls, says, together } from "./chat-fixture";
import { BesideChat } from "./details-screen";

/** Ada's page of the chat, and what somebody could press there. */
async function open() {
  const { ada, id, connection, page } = await together();
  const held: (() => void)[] = [];
  const line = { isHeld: true };
  between((asked) => {
    const isMeant = ["inviteByName", "updateTitle", "deleteChat", "removeUser"].some((method) =>
      calls(asked, method),
    );
    if (isMeant && line.isHeld) held.push(asked.pass);
    else asked.pass();
  });
  connection.open();
  await says(page);
  const went: string[] = [];
  const at = { id, connection, go: (path: string) => void went.push(path) };
  const beside = new BesideChat(at, (title) => page.chat.rename(title));
  const come = (): void => {
    beside.start(ada, () => undefined);
  };
  come();
  onTestFinished(() => {
    beside.end();
  });
  await vi.waitFor(() => {
    expect(beside.now.company.members).toHaveLength(2);
  });
  return {
    ...{ id, beside, went, come },
    now: () => beside.show(beside.now, page.now().title),
    /** What was asked gets there, and all that comes after it. */
    letGo: async (count: number): Promise<void> => {
      await vi.waitFor(() => {
        expect(held).toHaveLength(count);
      });
      line.isHeld = false;
      for (const go of held) go();
    },
  };
}

it("tells whoever comes back what became of a name and of an invitation", async () => {
  const { id, beside, now, come, letGo } = await open();
  now().Details.Username.onType("Nobody at all");
  now().Details["Let in"].onPress?.();
  now().Details.Rename.onPress();
  now().Details["New title"].onType(" Lake ");
  now().Details["New title"].onEnter();
  beside.rest();
  await letGo(2);
  await vi.waitFor(() => {
    expect(beside.now).toMatchObject({ isInviting: false, whyNot: { invited: "User not found" } });
  });
  come();
  expect(now().Details).toMatchObject({
    ...{ "Not invited": "User not found", Username: { value: "Nobody at all" } },
    Title: "seen",
  });
  expect(await testPrisma.chat.findUnique({ where: { id } })).toMatchObject({ title: "Lake" });
});

/** What the server says after this has come by then. */
const aMoment = (): Promise<void> =>
  new Promise((go) => {
    setTimeout(go, 150);
  });

it("goes to the list with whoever has deleted the chat, and asks them nothing meanwhile", async () => {
  const { now, went, letGo } = await open();
  now().Details["Delete Chat"]();
  now().Question?.["Do it"].onPress?.();
  // One can't take it back any more, or say it twice
  expect(now().Question).toMatchObject({ Cancel: null, "Do it": { onPress: null }, onClose: null });
  await letGo(1);
  await vi.waitFor(() => {
    expect(went).toEqual(["/chats"]);
  });
  expect(now().Question).toBeNull();
});

it("takes nobody along who has gone on before the chat was deleted", async () => {
  const { id, beside, now, went, letGo } = await open();
  now().Details["Delete Chat"]();
  now().Question?.["Do it"].onPress?.();
  beside.rest();
  await letGo(1);
  await aMoment();
  expect(await testPrisma.chat.findUnique({ where: { id } })).toBeNull();
  expect(went).toEqual([]);
});

it("closes only the question that was answered", async () => {
  const { beside, now, come, letGo } = await open();
  now().Details["Delete Chat"]();
  now().Question?.["Do it"].onPress?.();
  beside.rest();
  expect(now().Question).toBeNull();
  come();
  now().Details["Delete Chat"]();
  await letGo(1);
  await aMoment();
  expect(now().Question).toMatchObject({ "Are you sure": "Delete this chat?" });
});
