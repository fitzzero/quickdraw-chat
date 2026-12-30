// The line to the database goes dead, and nobody says so. No request waits for that for long, what
// somebody has been told is stored stays stored, and afterwards all is as before. It needs a real
// PostgreSQL (TEST_DATABASE_URL, as in CI), since the database in memory has no line.
import { randomUUID } from "node:crypto";
import type { Socket } from "node:net";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { trackPrisma } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";
import { openDatabase, setTestPrisma } from "@project/db/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestApp, subscribeScope, user, type ApiTestApp } from "../utils/app.js";
import { SilentLine } from "../utils/silent-line.js";

/** How long a query may take in here, in milliseconds. */
const LIMIT = 1_000;
/** A computer that does other things as well needs so much longer at most. */
const SLACK = 900;
const { TEST_DATABASE_URL: database = "" } = process.env;

/** How long something took, and what became of it. */
async function timed(work: Promise<unknown>): Promise<{ ms: number; error: unknown }> {
  const from = performance.now();
  const error = await work.then(
    () => undefined,
    (why: unknown) => why,
  );
  return { ms: performance.now() - from, error };
}
const codeOf = (error: unknown): unknown =>
  error instanceof QuickdrawError ? error.code : (error ?? "stored");

describe.skipIf(database === "")("a database that goes silent", () => {
  let line: SilentLine;
  /** The server's way to the database, by the line, and the test's own, past it. */
  let server: ReturnType<typeof openDatabase>;
  let direct: ReturnType<typeof openDatabase>;
  let db: PrismaClient;

  beforeAll(() => {
    direct = openDatabase(database, { limitMs: 20_000, max: 2 });
  });
  afterAll(async () => {
    await direct.client.$disconnect();
    await direct.pool.end();
  });
  beforeEach(async () => {
    line = await SilentLine.open(database);
    server = openDatabase(line.url, { limitMs: LIMIT, connectMs: 2 * LIMIT, max: 10, min: 5 });
    db = server.client;
  });
  afterEach(async () => {
    line.cut();
    await server.client.$disconnect();
    await server.pool.end();
    line.close();
  });

  const add = (name: string): Promise<unknown> =>
    db.user.create({ data: { name, email: `${name}@test.com` } });
  const isThere = async (name: string): Promise<boolean> =>
    (await direct.client.user.count({ where: { name } })) === 1;
  /** So many connections are open, and rest. */
  const warm = (count: number): Promise<unknown> =>
    Promise.all(Array.from({ length: count }, () => db.$queryRaw`SELECT pg_sleep(0.05)::text`));

  /** The ways in which a silence ends. */
  const ends = [
    [
      "goes on",
      (): void => {
        line.goOn();
      },
    ],
    [
      "breaks",
      (): void => {
        line.cut();
      },
    ],
    [
      "stays dead, and new lines work",
      (): void => {
        line.forget();
      },
    ],
  ] as const;

  describe.each(ends)("when the line %s", (_how, end) => {
    it("one query fails after the limit, and what somebody else writes next is stored", async () => {
      await add("before");
      line.goSilent();
      const { ms, error } = await timed(db.user.count());
      expect(codeOf(error)).toBe("TIMEOUT");
      expect(ms).toBeLessThan(LIMIT + SLACK);
      end();
      await add("after");
      expect(await isThere("after")).toBe(true);
    });

    it("a transaction fails after twice the limit, and what somebody else writes next is stored", async () => {
      await add("before");
      const { ms, error } = await timed(
        db.$transaction(async (tx) => {
          await tx.user.update({ where: { name: "before" }, data: { image: "half" } });
          line.goSilent();
          await tx.user.count();
        }),
      );
      expect(codeOf(error)).toBe("TIMEOUT");
      expect(ms).toBeLessThan(2 * LIMIT + SLACK);
      end();
      await add("after");
      expect(await isThere("after")).toBe(true);
      // The row that the transaction had in hand is free, and as it was
      const { image } = await db.user.update({
        where: { name: "before" },
        data: { emailVerified: true },
      });
      expect(image).toBeNull();
    });

    it("one that commits in the silence says TIMEOUT, since nobody knows", async () => {
      await add("before");
      const { error } = await timed(
        db.$transaction(async (tx) => {
          await tx.user.create({ data: { name: "maybe", email: "maybe@test.com" } });
          line.goSilent();
        }),
      );
      expect(codeOf(error)).toBe("TIMEOUT");
      end();
      await add("after");
      expect(await isThere("after")).toBe(true);
    });

    it("a hundred requests at once fail, and the pool gets well by itself", async () => {
      await warm(10);
      line.goSilent();
      const { ms } = await timed(
        Promise.allSettled(Array.from({ length: 100 }, () => db.user.count())),
      );
      // Ten at a time, and whoever waits too long for a connection fails as well
      expect(ms).toBeLessThan(4 * LIMIT + 2 * SLACK);
      end();
      const names = Array.from({ length: 100 }, (_, k) => `after ${String(k)}`);
      const { ms: then, error } = await timed(Promise.all(names.map(add)));
      expect(codeOf(error)).toBe("stored");
      // A connection that the pool was still opening in the silence takes its place until it gives up
      expect(then).toBeLessThan(2 * LIMIT + SLACK);
      expect(await direct.client.user.count({ where: { name: { in: names } } })).toBe(100);
      expect(server.pool.totalCount).toBeLessThanOrEqual(10);
      expect(server.pool.waitingCount).toBe(0);
    });
  });

  /** What was sent when the line broke, and how. */
  const breaks = [
    ["one query", "INSERT", "closed"],
    ["one query", "INSERT", "reset"],
    ["a transaction", "COMMIT", "closed"],
    ["a transaction", "COMMIT", "reset"],
  ] as const;

  it.each(breaks)(
    "%s (%s) whose line is %s before the limit says TIMEOUT, since it may be stored",
    async (what, word, how) => {
      await add("before");
      line.loseAnswerTo(word, how);
      const data = { name: "maybe", email: "maybe@test.com" };
      const { ms, error } = await timed(
        what === "one query"
          ? add("maybe")
          : db.$transaction(async (tx) => {
              await tx.user.create({ data });
            }),
      );
      expect(codeOf(error)).toBe("TIMEOUT");
      expect(ms).toBeLessThan(LIMIT);
      expect(await isThere("maybe")).toBe(true);
      await add("after");
      expect(await isThere("after")).toBe(true);
    },
  );

  it("a line that the system gives up before the limit says TIMEOUT, whatever it calls that", async () => {
    server.pool.once("acquire", ({ connection }: { connection: { stream: Socket } }) => {
      const code = "EHOSTUNREACH";
      const why = Object.assign(new Error(`read ${code}`), { code, errno: -113, syscall: "read" });
      setTimeout(() => connection.stream.destroy(why), 100);
    });
    const { ms, error } = await timed(db.$queryRaw`SELECT pg_sleep(0.5)::text`);
    expect(codeOf(error)).toBe("TIMEOUT");
    expect(ms).toBeLessThan(LIMIT);
  });

  it("a query that was never sent doesn't say TIMEOUT", async () => {
    line.close();
    const { error } = await timed(db.user.count());
    expect(error).toBeInstanceOf(Error);
    expect(codeOf(error)).not.toBe("TIMEOUT");
  });

  it("the database looks after dead lines itself", async () => {
    const rows = await db.$queryRaw`
      SELECT name, setting FROM pg_settings
      WHERE name LIKE 'tcp_%' OR name = 'idle_in_transaction_session_timeout' ORDER BY name`;
    expect(rows).toEqual([
      { name: "idle_in_transaction_session_timeout", setting: String(LIMIT) },
      { name: "tcp_keepalives_count", setting: "3" },
      { name: "tcp_keepalives_idle", setting: "30" },
      { name: "tcp_keepalives_interval", setting: "10" },
      { name: "tcp_user_timeout", setting: "60000" },
    ]);
  });

  it("costs one request its time, and not one for each connection that rests", async () => {
    await warm(5);
    // It says so once a connection has really ended, and not when it only waits for a goodbye
    let ended = 0;
    server.pool.on("remove", () => {
      ended += 1;
    });
    // They have rested for longer than the limit
    await new Promise((go) => {
      setTimeout(go, LIMIT + 100);
    });
    line.goSilent();
    line.forget();
    expect(codeOf((await timed(db.user.count())).error)).toBe("TIMEOUT");
    const { ms, error } = await timed(Promise.all([add("one"), add("two"), add("three")]));
    expect(codeOf(error)).toBe("stored");
    expect(ms).toBeLessThan(LIMIT);
    expect(ended).toBe(5);
  });

  describe("in a chat", () => {
    let app: ApiTestApp;
    let ada: string;
    let chatId: string;

    beforeEach(async () => {
      setTestPrisma(db);
      app = await startTestApp();
      ({ id: ada } = await db.user.create({ data: { name: "Ada", email: "ada@test.com" } }));
      ({ id: chatId } = await app.as(user(ada)).chatService.createChat({ title: "Quiet" }));
    });
    afterEach(async () => {
      line.cut();
      await app.close();
      setTestPrisma(direct.client);
    });

    it("the page hears that it didn't load, and loads it afterwards", async () => {
      const socket = await app.connect(user(ada));
      line.goSilent();
      const { ms } = await timed(subscribeScope(socket, "messageService", "byChat", chatId));
      expect(ms).toBeLessThan(2 * LIMIT + SLACK);
      line.forget();
      const page = await subscribeScope(socket, "messageService", "byChat", chatId);
      expect(page.ok).toBe(true);
    });

    it("a message whose answer got lost is there once, and everybody hears it", async () => {
      const { id: ben } = await direct.client.user.create({
        data: { name: "Ben", email: "ben@test.com" },
      });
      await app.as(user(ada)).chatService.inviteUser({ id: chatId, userId: ben, level: "Read" });
      const socket = await app.connect(user(ben));
      await subscribeScope(socket, "messageService", "byChat", chatId);
      const message = { id: randomUUID(), chatId, content: "Is anybody there?" };
      const send = (): Promise<unknown> => app.as(user(ada)).messageService.postMessage(message);
      const hears = async (): Promise<string> => {
        app.frames.clear();
        const frame = app.frames.waitFor({ event: "qd:c", userId: ben });
        await timed(send());
        return JSON.stringify(await frame);
      };

      // It's stored, and Ada hears that nobody knows. Her page looks, and may send it again
      line.loseAnswerTo("COMMIT");
      expect(await hears()).toContain(message.content);
      expect(await direct.client.message.count({ where: { chatId } })).toBe(1);
      expect(codeOf((await timed(send())).error)).toBe("CONFLICT");
      // Ben also hears it if the database was still silent the first time
      expect(await hears()).toContain(message.content);
      expect(await direct.client.message.count({ where: { chatId } })).toBe(1);
    });
  });

  it("the tracked client says the same", async () => {
    const tracked = trackPrisma(db);
    await add("before");
    line.goSilent();
    const { error } = await timed(tracked.user.updateMany({ data: { image: null } }));
    expect(codeOf(error)).toBe("TIMEOUT");
  });
});
