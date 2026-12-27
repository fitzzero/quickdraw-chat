// What one sends in a chat, against the real server: it's there at once, and nothing of it gets lost.
import { expect, it, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { NO, between, calls, refuse, says, together, watch } from "./chat-fixture";

it("says it of what I send already while it's on its way", async () => {
  const { id, connection, page } = await together();
  connection.open();
  await says(page);
  for (const [k, words] of ["one", "two"].entries()) {
    page.outbox.send(words);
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
  page.outbox.send("I do");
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

it("asks nothing more for a message that the list has heard of", async () => {
  const { connection, page } = await together();
  const all: string[] = [];
  between((asked) => {
    all.push(asked.event);
    asked.pass();
  });
  connection.open();
  await says(page);
  const { length } = all;
  page.outbox.send("I do");
  await says(page, "Ada: I do");
  // Longer than the outbox waits for the list
  await new Promise((go) => {
    setTimeout(go, 1_300);
  });
  expect(all.slice(length)).toEqual(["qd:call"]);
});

it("keeps what the server refuses, and why, until I send it again or let it go", async () => {
  const { id, connection, page } = await together();
  const { mend } = refuse((asked) => calls(asked, "postMessage"));
  connection.open();
  await says(page);
  page.outbox.send("I do");
  page.outbox.send("Never mind");
  await vi.waitFor(() => {
    expect(page.now().refused).toMatchObject([
      { words: "I do", error: { code: "INTERNAL" } },
      { words: "Never mind" },
    ]);
  });
  expect(page.now()).toMatchObject({ messages: [], coming: [] });
  const [first, second] = page.now().refused ?? [];
  mend();
  page.outbox.dismiss(second?.id ?? "");
  expect(page.now().refused).toEqual([first]);
  page.outbox.retry(first?.id ?? "");
  expect(page.now()).toMatchObject({ coming: [{ words: "I do" }], refused: [] });
  await says(page, "Ada: I do");
  expect(page.now()).toMatchObject({ coming: [], refused: [] });
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
});

it("writes nothing twice when only the answer was lost", async () => {
  const { ada, id: chatId, connection, page } = await together();
  const { mend } = refuse((asked) => calls(asked, "postMessage"));
  connection.open();
  await says(page);
  page.outbox.send("I do");
  await vi.waitFor(() => {
    expect(page.now().refused).toHaveLength(1);
  });
  // The server has it, and nobody has heard of it
  const [{ id } = { id: "" }] = page.now().refused ?? [];
  await testPrisma.message.create({ data: { id, chatId, userId: ada, content: "I do" } });
  mend();
  page.outbox.retry(id);
  expect(page.now()).toMatchObject({ coming: [{ id, words: "I do" }], refused: [] });
  // Nobody tells the list, so it's asked again after a moment
  await vi.waitFor(
    () => {
      expect(page.now()).toMatchObject({ messages: [{ id, words: "I do" }], coming: [] });
    },
    { timeout: 5_000 },
  );
  expect(page.now().refused).toEqual([]);
  expect(await testPrisma.message.findMany({ where: { chatId } })).toHaveLength(1);
});

it("doesn't say that a message wasn't sent once it's there", async () => {
  const { id, connection, page } = await together();
  between((asked) => {
    if (!calls(asked, "postMessage")) {
      asked.pass();
      return;
    }
    asked.answer(NO("TIMEOUT"));
    // It gets there a moment later
    setTimeout(asked.pass, 100, () => undefined);
  });
  connection.open();
  await says(page);
  page.outbox.send("I do");
  await vi.waitFor(() => {
    expect(page.now().refused).toMatchObject([{ words: "I do", error: { code: "TIMEOUT" } }]);
  });
  await says(page, "Ada: I do");
  expect(page.now()).toMatchObject({ coming: [], refused: [] });
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
});

it("lets the next one go when the list has a message before the server says that it went wrong", async () => {
  const { connection, page } = await together();
  const late: (() => void)[] = [];
  between((asked) => {
    if (!calls(asked, "postMessage")) {
      asked.pass();
      return;
    }
    asked.pass(() => {
      late.push(() => {
        asked.answer(NO("TIMEOUT"));
      });
    });
  });
  connection.open();
  await says(page);
  page.outbox.send("I do");
  await says(page, "Ada: I do");
  expect(page.now()).toMatchObject({ coming: [], isSending: true });
  await vi.waitFor(() => {
    expect(late).toHaveLength(1);
  });
  late[0]?.();
  await vi.waitFor(() => {
    expect(page.now().isSending).toBeUndefined();
  });
  expect(page.now()).toMatchObject({ coming: [], refused: [] });
});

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
  const { ada, id, connection, page } = await together();
  const { next } = hold();
  connection.open();
  await says(page);
  page.outbox.send("One");
  await next("INTERNAL");
  await vi.waitFor(() => {
    expect(page.now().refused).toMatchObject([{ words: "One" }]);
  });
  page.outbox.send("Two");
  page.chat.end();

  const again = watch(connection, id, ada, page.outbox);
  await says(again);
  expect(again.now()).toMatchObject({
    ...{ refused: [{ words: "One" }], coming: [{ words: "Two", name: "Ada" }], isSending: true },
  });
  await next("INTERNAL");
  await vi.waitFor(() => {
    expect(again.now().refused).toMatchObject([{ words: "One" }, { words: "Two" }]);
  });
  expect(again.now()).toMatchObject({ coming: [] });
  expect(again.now().isSending).toBeUndefined();
});

it("hears what becomes of a message while nobody is there, and tells nobody then", async () => {
  const { ada, id, connection, page } = await together();
  const { next } = hold();
  connection.open();
  await says(page);
  page.outbox.send("One");
  page.outbox.send("Two");
  page.chat.end();
  const { length } = page.all;
  await next("INTERNAL");
  await next();
  await vi.waitFor(() => {
    expect(page.outbox.isSending).toBe(false);
  });
  expect(page.outbox.refused).toMatchObject([{ words: "One" }]);
  // Whoever has gone on to another page would find this chat's name there
  expect(page.all).toHaveLength(length);

  const again = watch(connection, id, ada, page.outbox);
  await says(again, "Ada: Two");
  expect(again.now()).toMatchObject({ coming: [], refused: [{ words: "One" }] });
});

it("doesn't wait for good for a message that the list never gets", async () => {
  const { id, connection, page } = await together();
  // As when somebody deletes it before this page has heard of it
  const lost = { isBusy: true };
  between((asked) => {
    if (lost.isBusy && calls(asked, "postMessage")) asked.answer({ ok: true, d: { id: "gone" } });
    else asked.pass();
  });
  connection.open();
  await says(page);
  page.outbox.send("Never mind");
  expect(page.now()).toMatchObject({ coming: [{ words: "Never mind" }], isSending: true });
  await vi.waitFor(() => {
    expect(page.now().isSending).toBeUndefined();
  });
  await vi.waitFor(
    () => {
      expect(page.now()).toMatchObject({ messages: [], coming: [], refused: [] });
    },
    { timeout: 5_000 },
  );
  lost.isBusy = false;
  page.outbox.send("I do");
  await says(page, "Ada: I do");
  expect(await testPrisma.message.findMany({ where: { chatId: id } })).toHaveLength(1);
});
