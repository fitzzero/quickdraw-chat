// What one sends in a chat, against the real server: it's there at once, and nothing of it gets lost.
import { expect, it, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { user } from "../../../api/src/__tests__/utils/app";
import { NO, app, before, between, calls, refuse, says, together } from "./chat-fixture";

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

it("has what I send below all others, also on a device whose clock is slow", async () => {
  const { ben, id, connection, page } = await together();
  const createdAt = new Date(Date.now() + 60 * 60_000);
  const words = { chatId: id, userId: ben, content: "Who brings lamps?" };
  await testPrisma.message.create({ data: { ...words, createdAt } });
  // The moment between the answer and the server's own copy, which has the server's time
  between((asked) => {
    if (calls(asked, "postMessage")) asked.answer({ ok: true, d: { id: "new" } });
    else asked.pass();
  });
  connection.open();
  await says(page, "Ben: Who brings lamps?");
  page.chat.send("I do");
  expect(page.now().coming).toMatchObject([{ words: "I do" }]);
  await says(page, "Ben: Who brings lamps?", "Ada: I do");
});

/** The page has heard what the list has to say, and the server has had no time for anything. */
const heard = (): Promise<void> => Promise.resolve();
it("keeps what the server refuses, and why, until I send it again or let it go", async () => {
  const { id, connection, page } = await together();
  const { mend } = refuse((asked) => calls(asked, "postMessage"));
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
  second?.dismiss();
  await heard();
  expect(page.now().refused).toMatchObject([{ id: first?.id, words: "I do" }]);
  first?.retry();
  await heard();
  expect(page.now()).toMatchObject({ coming: [{ id: first?.id, words: "I do" }], refused: [] });
  await says(page, "Ada: I do");
  expect(page.now()).toMatchObject({ coming: [], refused: [] });
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
});

it.each(["has", "has never heard of"] as const)(
  "checks what became of a message when the line drops before the answer, and the server %s it",
  async (what) => {
    const { id, connection, page } = await together();
    const line = { isBad: true };
    const drop = (): void => {
      line.isBad = false;
      connection.socket.io.engine.close();
    };
    between((asked) => {
      if (!line.isBad || !calls(asked, "postMessage")) asked.pass();
      else if (what === "has") asked.pass(drop);
      else drop();
    });
    connection.open();
    await says(page);
    page.chat.send("I do");
    const sent = page.now().coming?.[0]?.id ?? "";
    await vi.waitFor(() => {
      expect(page.now()).toMatchObject({ coming: [{ id: sent }], checking: new Set([sent]) });
    });
    // The line rests for a moment before it tries again
    await vi.waitFor(
      () => {
        expect(page.now().checking).toBeUndefined();
      },
      { timeout: 6_000 },
    );
    if (what !== "has") {
      expect(page.now()).toMatchObject({ messages: [], coming: [], refused: [{ id: sent }] });
      page.now().refused?.[0]?.retry();
    }
    await says(page, "Ada: I do");
    expect(page.now()).toMatchObject({ messages: [{ id: sent }], coming: [], refused: [] });
    expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
  },
);

it("has the news again soon when the server refuses the list just as the line is back", async () => {
  const { ben, id, connection, page } = await together();
  await before(id, ben, 1);
  const server = { isBusy: false, hasLost: false };
  between((asked) => {
    const isList = asked.event === "qd:col:sub";
    if (server.isBusy && isList) {
      server.isBusy = false;
      asked.answer(NO("INTERNAL"));
    } else if (server.hasLost || !calls(asked, "postMessage")) asked.pass();
    else {
      asked.pass(() => {
        [server.hasLost, server.isBusy] = [true, true];
        connection.socket.io.engine.close();
      });
    }
  });
  connection.open();
  await says(page, "Ben: Line 1");
  page.chat.send("I do");
  // The line rests for a moment, and then the list does
  await vi.waitFor(() => says(page, "Ben: Line 1", "Ada: I do"), { timeout: 15_000 });
  expect(server).toEqual({ isBusy: false, hasLost: true });
  expect(page.now()).toMatchObject({ coming: [], refused: [] });
  await app.as(user(ben)).messageService.postMessage({ chatId: id, content: "Good" });
  await says(page, "Ben: Line 1", "Ada: I do", "Ben: Good");
});

it.each(["after", "before"] as const)(
  "doesn't say that a message wasn't sent when it gets there %s the server has given up on it",
  async (when) => {
    const { id, connection, page } = await together();
    const next: (() => void)[] = [];
    between((asked) => {
      const giveUp = (): void => {
        asked.answer(NO("TIMEOUT"));
      };
      if (!calls(asked, "postMessage")) asked.pass();
      else if (when === "after") {
        giveUp();
        next.push(() => {
          asked.pass(() => undefined);
        });
      } else {
        asked.pass(() => {
          next.push(giveUp);
        });
      }
    });
    connection.open();
    await says(page);
    page.chat.send("I do");
    await vi.waitFor(() => {
      expect(next).toHaveLength(1);
      // Nobody has heard yet that it's there, or that it took too long
      const [coming, refused] = [[{ words: "I do" }], [{ error: { code: "TIMEOUT" } }]];
      expect(page.now()).toMatchObject(when === "after" ? { coming: [], refused } : { coming });
    });
    next[0]?.();
    await says(page, "Ada: I do");
    // And the next one can go
    expect(page.now()).toMatchObject({ coming: [], refused: [] });
    expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
  },
);

/** Every message that somebody sends waits here until the test lets it go on. */
function hold() {
  const held: ((code?: string) => void)[] = [];
  between((asked) => {
    if (calls(asked, "postMessage")) {
      held.push((code) => {
        if (code === undefined) asked.pass();
        else asked.answer(NO(code));
      });
    } else asked.pass();
  });
  return {
    /** With a code, the server refuses it. */
    next: async (code?: string): Promise<void> => {
      await vi.waitFor(() => {
        expect(held).not.toHaveLength(0);
      });
      held.shift()?.(code);
    },
  };
}

it("keeps for whoever comes back what was refused, and what is on its way", async () => {
  const { connection, page } = await together();
  const { next } = hold();
  connection.open();
  await says(page);
  page.chat.send("One");
  await next("INTERNAL");
  await vi.waitFor(() => {
    expect(page.now().refused).toMatchObject([{ words: "One" }]);
  });
  page.chat.send("Two");
  page.chat.end();

  page.come();
  await says(page);
  expect(page.now()).toMatchObject({
    ...{ refused: [{ words: "One" }], coming: [{ words: "Two", name: "Ada" }] },
  });
  await next("INTERNAL");
  await vi.waitFor(() => {
    expect(page.now().refused).toMatchObject([{ words: "One" }, { words: "Two" }]);
  });
  expect(page.now()).toMatchObject({ coming: [] });
});

it.each(["rest", "end"] as const)(
  "hears what becomes of a message while nobody is there, and tells nobody then: %s",
  async (leaves) => {
    const { id, connection, page } = await together();
    const { next } = hold();
    connection.open();
    await says(page);
    page.chat.send("One");
    page.chat.send("Two");
    page.chat[leaves]();
    const { length } = page.all;
    await next("INTERNAL");
    await next();
    await vi.waitFor(async () => {
      expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
    });
    // Whoever has gone on to another page would find this chat's name there
    expect(page.all).toHaveLength(length);

    page.come();
    await says(page, "Ada: Two");
    expect(page.now()).toMatchObject({ coming: [], refused: [{ words: "One" }] });
  },
);
