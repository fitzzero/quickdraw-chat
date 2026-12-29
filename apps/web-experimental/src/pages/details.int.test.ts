// What stands beside a chat, against the real server: what one does there, and what becomes of it when
// one has gone on by the time of the answer.
import { expect, it, onTestFinished, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { user } from "../../../api/src/__tests__/utils/app";
import { app, between, calls, says, together } from "./chat-fixture";
import { BesideChat } from "./details-screen";

/** Ada's page of the chat, and what somebody could press there. */
async function open() {
  const { ada, ben, id, connection, page } = await together();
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
    ...{ ada, ben, id, beside, went, come },
    now: () => beside.show(beside.now, page.now().title),
    /** Somebody goes to another page (chat-screen.ts). */
    leave: (): void => {
      beside.close();
      beside.rest();
    },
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
  const { id, beside, now, come, leave, letGo } = await open();
  now().Details.Username.onType("Nobody at all");
  now().Details["Let in"].onPress?.();
  now().Details.Rename.onPress();
  now().Details["New title"].onType(" Lake ");
  now().Details["New title"].onEnter();
  leave();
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

const pressed = (button?: { readonly onPress?: (() => void) | null }): void => button?.onPress?.();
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
  const { id, now, went, leave, letGo } = await open();
  now().Details["Delete Chat"]();
  now().Question?.["Do it"].onPress?.();
  leave();
  await letGo(1);
  await aMoment();
  expect(await testPrisma.chat.findUnique({ where: { id } })).toBeNull();
  expect(went).toEqual([]);
});

it("closes only the question that was answered", async () => {
  const { now, come, leave, letGo } = await open();
  now().Details["Delete Chat"]();
  now().Question?.["Do it"].onPress?.();
  leave();
  expect(now().Question).toBeNull();
  come();
  now().Details["Delete Chat"]();
  await letGo(1);
  await aMoment();
  expect(now().Question).toMatchObject({ "Are you sure": "Delete this chat?" });
});

it("asks nobody any more who may not do it by now, or when it's done already", async () => {
  const { ada, ben, id, now } = await open();
  const setLevel = async (by: string, userId: string, level: "Read" | "Admin"): Promise<void> => {
    await app.as(user(by)).chatService.inviteUser({ id, userId, level });
  };
  const isGone = (): Promise<void> =>
    vi.waitFor(() => {
      expect(now().Question).toBeNull();
    });
  await setLevel(ada, ben, "Admin");
  now().Details["Delete Chat"]();
  expect(now().Question).toMatchObject({ "Are you sure": "Delete this chat?" });
  await setLevel(ben, ada, "Read");
  await isGone();
  // It doesn't come back with the right to it
  await setLevel(ben, ada, "Admin");
  await vi.waitFor(() => {
    expect(now().Details.is).toContain("can delete");
  });
  expect(now().Question).toBeNull();

  const { items = [], row, shared } = now().Details.Member;
  const bens = items.find((member) => member.id === ben);
  if (bens) pressed(row(bens, shared).Remove);
  expect(now().Question).toMatchObject({ "Are you sure": "Remove this member?" });
  await app.as(user(ben)).chatService.leaveChat({ id });
  await isGone();
});
