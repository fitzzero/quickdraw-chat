// What the tests of a chat begin with: the real server, two people in one chat, and what one of them
// sees there. Whoever imports this has a server for as long as that file runs.
import {
  type QuickdrawConnection,
  createQuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";
import { afterAll, beforeAll, expect, onTestFinished, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { type ApiTestApp, startTestApp, user } from "../../../api/src/__tests__/utils/app";
import { LiveChat, type Talk } from "./chat";

export let app: ApiTestApp;
beforeAll(async () => {
  app = await startTestApp();
});
afterAll(async () => {
  await app.close();
});

/** Somebody's line to the server, which isn't open yet. */
export function connect(userId: string): QuickdrawConnection {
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
export function watch(connection: QuickdrawConnection, id: string, me: string) {
  const all: Talk[] = [];
  const chat = new LiveChat(connection, { id, me });
  /** Somebody opens the page, for the first time or once more. */
  const come = (): void => {
    chat.start((talk) => {
      all.push(talk);
    });
  };
  come();
  onTestFinished(() => {
    chat.end();
  });
  return { all, now: (): Talk => all.at(-1) ?? {}, chat, come };
}
const wordsIn = ({ messages }: Talk): readonly string[] | undefined =>
  messages?.map(({ name, words }) => `${name}: ${words}`);
export const says = (
  page: { readonly now: () => Talk },
  ...lines: readonly string[]
): Promise<void> =>
  vi.waitFor(() => {
    expect(wordsIn(page.now())).toEqual(lines);
  });

/** Ada and Ben in one chat, and Ada's page there. */
export async function together() {
  const [ada, ben] = [await createTestUser({ name: "Ada" }), await createTestUser({ name: "Ben" })];
  const { id } = await createTestChat({
    title: "Garden",
    members: [{ userId: ada.id }, { userId: ben.id }],
  });
  const connection = connect(ada.id);
  const page = watch(connection, id, ada.id);
  return { ada: ada.id, ben: ben.id, id, connection, page };
}
/** Messages of the past, one a minute until now, or until another time. Nobody hears of them. */
export async function before(
  chatId: string,
  authorId: string,
  count: number,
  until = Date.now(),
): Promise<void> {
  const start = until - count * 60_000;
  await testPrisma.message.createMany({
    data: Array.from({ length: count }, (_, k) => ({
      ...{ chatId, authorId, text: `Line ${String(k + 1)}` },
      createdAt: new Date(start + k * 60_000),
    })),
  });
}

type Reply = (answer: object) => void;
const isReply = (one: unknown): one is Reply => typeof one === "function";
/** Something that a page asks, and what becomes of it. */
interface Asked {
  readonly event: string;
  readonly envelope: unknown;
  readonly answer: Reply;
  /** The server hears of it. With an answer of one's own, the page doesn't hear what it says. */
  readonly pass: (instead?: Reply) => void;
}
/** Stands between the server and every page that comes after this, until the test is over. */
export function between(does: (asked: Asked) => void): void {
  const now = { isOver: false };
  onTestFinished(() => {
    now.isOver = true;
  });
  app.server.io.on("connection", (socket) => {
    if (now.isOver) return;
    socket.use((packet, next) => {
      const all: readonly unknown[] = packet;
      const [event, envelope, answer] = all;
      if (!isReply(answer)) {
        next();
        return;
      }
      const pass = (instead?: Reply): void => {
        if (instead) packet[2] = instead;
        next();
      };
      does({ event: String(event), envelope, answer, pass });
    });
  });
}
export const NO = (code: string) => ({ ok: false, e: { code, message: "No" } });
/** Whether it calls this method. */
export const calls = ({ envelope }: Asked, method: string): boolean =>
  JSON.stringify(envelope).includes(method);
/** The server refuses all of these until `mend` is called. */
export function refuse(isMeant: (asked: Asked) => boolean, code = "INTERNAL") {
  const server = { isBusy: true };
  between((asked) => {
    if (server.isBusy && isMeant(asked)) asked.answer(NO(code));
    else asked.pass();
  });
  return {
    mend: (): void => {
      server.isBusy = false;
    },
  };
}
