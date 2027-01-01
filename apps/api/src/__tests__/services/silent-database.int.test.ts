// The line to the database goes dead, and nobody says so. No request waits for that for long, what
// somebody has been told is stored stays stored, and afterwards all is as before. It needs a real
// PostgreSQL (TEST_DATABASE_URL, as in CI), since the database in memory has no line.
import { randomUUID } from "node:crypto";
import { createServer, type Socket } from "node:net";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { shouldRetry } from "@fitzzero/quickdraw-core/client/core";
import { trackPrisma } from "@fitzzero/quickdraw-core/prisma";
import type { PrismaClient } from "@project/db";
import { openTestDatabase, setTestPrisma } from "@project/db/testing";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
/** The pool behind a client. quickdraw keeps it to itself, but every query asks it for a connection. */
async function poolOf(prisma: PrismaClient): Promise<Pool> {
  const connect = vi.spyOn(Pool.prototype, "connect");
  await prisma.$queryRaw`SELECT 1`;
  const pool: unknown = connect.mock.contexts[0];
  connect.mockRestore();
  if (!(pool instanceof Pool)) throw new Error("The client has no pool of pg's");
  return pool;
}
const codeOf = (error: unknown): unknown =>
  error instanceof QuickdrawError ? error.code : (error ?? "stored");

/** What stands before a database that is away, such as a proxy, takes a connection all the same. Then it */
const away = [
  ["closes it", (near: Socket): void => void near.destroy()],
  ["resets it", (near: Socket): void => void near.resetAndDestroy()],
  [
    "closes it after the greeting",
    (near: Socket): void => void near.once("data", () => near.destroy()),
  ],
  [
    "fails at TLS",
    (near: Socket): void => {
      // It says yes to TLS, and then something that is none
      near.once("data", () => {
        near.write("S");
        near.once("data", () => near.end("This is no TLS"));
      });
    },
  ],
] as const;

// This one needs no PostgreSQL
it.each(away)(
  "a write that was never sent doesn't say that it may be stored: something %s",
  async (_, end) => {
    const proxy = createServer((near) => {
      near.on("error", () => undefined);
      end(near);
    });
    await new Promise<void>((resolve) => {
      proxy.listen(0, "127.0.0.1", resolve);
    });
    const address = proxy.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    const tls = _ === "fails at TLS" ? "?sslmode=require" : "";
    const url = `postgresql://nobody:nothing@127.0.0.1:${String(port)}/none${tls}`;
    const opened = openTestDatabase({ url, limitMs: LIMIT });
    const { error } = await timed(
      opened.prisma.user.create({ data: { name: "Ada", email: "ada@test.com" } }),
    );
    await opened.close();
    proxy.close();
    expect(error).toBeInstanceOf(Error);
    expect(codeOf(error)).not.toBe("TIMEOUT");
  },
);

describe.skipIf(database === "")("a database that goes silent", () => {
  let line: SilentLine;
  /** The server's way to the database, by the line, and the test's own, past it. */
  let server: ReturnType<typeof openTestDatabase>;
  let direct: ReturnType<typeof openTestDatabase>;
  let db: PrismaClient;

  beforeAll(() => {
    direct = openTestDatabase({ url: database, limitMs: 20_000, max: 2, min: 0 });
  });
  afterAll(async () => {
    await direct.close();
  });
  beforeEach(async () => {
    line = await SilentLine.open(database);
    server = openTestDatabase({
      url: line.url,
      limitMs: LIMIT,
      connectMs: 2 * LIMIT,
      max: 10,
      min: 5,
    });
    db = server.prisma;
  });
  afterEach(async () => {
    line.cut();
    await server.close();
    line.close();
  });

  const add = (name: string): Promise<unknown> =>
    db.user.create({ data: { name, email: `${name}@test.com` } });
  const isThere = async (name: string): Promise<boolean> =>
    (await direct.prisma.user.count({ where: { name } })) === 1;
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
      const pool = await poolOf(db);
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
      expect(await direct.prisma.user.count({ where: { name: { in: names } } })).toBe(100);
      expect(pool.totalCount).toBeLessThanOrEqual(10);
      expect(pool.waitingCount).toBe(0);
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

  it.each(["closed", "reset"] as const)(
    "a read whose line is %s is asked once more by the page",
    async (how) => {
      await db.user.count();
      line.loseAnswerTo("SELECT", how);
      const { error } = await timed(db.user.count());
      expect(error).toBeInstanceOf(Error);
      // quickdraw tells the page its own errors as they are, and any other one as INTERNAL
      const told = error instanceof QuickdrawError ? error : new QuickdrawError("INTERNAL", "");
      expect(shouldRetry(0, told)).toBe(true);
    },
  );

  it("a write on a new connection that says nothing yet was never sent", async () => {
    line.loseAnswerTo("SET idle");
    const { error } = await timed(add("never"));
    expect(error).toBeInstanceOf(Error);
    expect(codeOf(error)).not.toBe("TIMEOUT");
    expect(await isThere("never")).toBe(false);
  });

  it("the log says why, and not once for each query", async () => {
    const written = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    try {
      await warm(5);
      line.goSilent();
      await Promise.allSettled(Array.from({ length: 5 }, () => db.user.count()));
      line.forget();
      await add("before");
      line.loseAnswerTo("INSERT", "closed");
      await timed(add("maybe"));
      const lines = written.mock.calls.map(([text]) => String(text));
      expect(lines.filter((text) => text.includes("Query read timeout"))).toHaveLength(1);
      expect(lines.filter((text) => text.includes("Connection terminated"))).toHaveLength(1);
    } finally {
      written.mockRestore();
    }
  });

  it("the database works on no more queries than the pool may have connections", async () => {
    const small = openTestDatabase({ url: database, limitMs: LIMIT, max: 2, min: 0 });
    const slow = async (): Promise<unknown> =>
      codeOf((await timed(small.prisma.$queryRaw`SELECT pg_sleep(8)::text AS given_up`)).error);
    for (let round = 0; round < 3; round += 1) {
      // And we come first with the word for that, or a page would ask the same once more
      expect(await Promise.all([slow(), slow()])).toEqual(["TIMEOUT", "TIMEOUT"]);
    }
    const rows = await direct.prisma.$queryRaw<{ working: number }[]>`
      SELECT count(*)::int AS working FROM pg_stat_activity
      WHERE state = 'active' AND query LIKE '%given_up%' AND pid <> pg_backend_pid()`;
    await small.close();
    expect(rows[0]?.working).toBeLessThanOrEqual(2);
  });

  it("a line that the system gives up before the limit says TIMEOUT, whatever it calls that", async () => {
    const pool = await poolOf(db);
    pool.once("acquire", ({ connection }: { connection: { stream: Socket } }) => {
      const code = "EHOSTUNREACH";
      const why = Object.assign(new Error(`read ${code}`), { code, errno: -113, syscall: "read" });
      setTimeout(() => connection.stream.destroy(why), 100);
    });
    const { ms, error } = await timed(db.$queryRaw`/* no read */ SELECT pg_sleep(0.5)::text`);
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
      WHERE name LIKE 'tcp_%' OR name IN ('idle_in_transaction_session_timeout', 'statement_timeout')
      ORDER BY name`;
    expect(rows).toEqual([
      { name: "idle_in_transaction_session_timeout", setting: String(LIMIT) },
      { name: "statement_timeout", setting: String(1.05 * LIMIT) },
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
    (await poolOf(db)).on("remove", () => {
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
      setTestPrisma(direct.prisma);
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

    /** Ben is in the chat, and has its messages open. */
    async function withBen() {
      const { id: ben } = await direct.prisma.user.create({
        data: { name: "Ben", email: "ben@test.com" },
      });
      await app.as(user(ada)).chatService.inviteUser({ id: chatId, userId: ben, level: "Read" });
      const socket = await app.connect(user(ben));
      expect((await subscribeScope(socket, "messageService", "byChat", chatId)).ok).toBe(true);
      app.frames.clear();
      return { ben, socket };
    }

    it("a message whose answer got lost is there once, and everybody hears it", async () => {
      const { ben } = await withBen();
      const message = { id: randomUUID(), chatId, text: "Is anybody there?" };
      const send = (): Promise<unknown> => app.as(user(ada)).messageService.postMessage(message);

      // It's stored, and Ada hears that nobody knows. Her page looks, and may send it again
      line.loseAnswerTo("COMMIT");
      const frame = app.frames.waitFor({ event: "qd:c", userId: ben });
      expect(codeOf((await timed(send())).error)).toBe("TIMEOUT");
      expect(JSON.stringify(await frame)).toContain(message.text);
      expect(codeOf((await timed(send())).error)).toBe("CONFLICT");
      expect(await direct.prisma.message.count({ where: { chatId } })).toBe(1);
    });

    it("everybody hears it also when the database is still silent at the first look", async () => {
      const { ben } = await withBen();
      const message = { id: randomUUID(), chatId, text: "Is anybody there?" };
      line.loseAnswerTo("COMMIT");
      const sent = timed(app.as(user(ada)).messageService.postMessage(message));
      await vi.waitFor(async () => {
        expect(await direct.prisma.message.count({ where: { chatId } })).toBe(1);
      });
      line.goSilent();
      expect(codeOf((await sent).error)).toBe("TIMEOUT");
      // The first look gets no answer either
      await new Promise((go) => {
        setTimeout(go, LIMIT + SLACK);
      });
      expect(app.frames({ event: "qd:c", userId: ben })).toEqual([]);
      line.forget();
      // quickdraw looks again after five seconds
      const frame = await app.frames.waitFor({ event: "qd:c", userId: ben }, 15_000);
      expect(JSON.stringify(frame)).toContain(message.text);
    });

    it("whoever is taken out while the answer gets lost hears nothing more", async () => {
      const { ben, socket } = await withBen();
      const ours = await app.connect(user(ada));
      await subscribeScope(ours, "messageService", "byChat", chatId);
      const heardBy = (userId: string): string =>
        JSON.stringify(app.frames({ event: "qd:c", userId }));
      const post = async (text: string): Promise<void> => {
        await app.as(user(ada)).messageService.postMessage({ chatId, text });
        await vi.waitFor(() => {
          expect(heardBy(ada)).toContain(text);
        });
      };
      await post("Hello, Ben");
      await vi.waitFor(() => {
        expect(heardBy(ben)).toContain("Hello, Ben");
      });
      app.frames.clear();

      line.loseAnswerTo("COMMIT");
      const removal = app.as(user(ada)).chatService.removeUser({ id: chatId, userId: ben });
      expect(codeOf((await timed(removal)).error)).toBe("TIMEOUT");
      expect(await direct.prisma.chatMember.count({ where: { chatId, userId: ben } })).toBe(0);
      // Right away: nobody waits until the server has found out
      await post("Ben is out");
      const again = await app.connect(user(ben));
      const { ok } = await subscribeScope(again, "messageService", "byChat", chatId);
      expect(ok).toBe(false);
      await vi.waitFor(() => {
        expect(socket.socket.connected).toBe(false);
      });
      await post("And stays out");
      expect(heardBy(ben)).not.toContain("out");
    });

    it("nobody in another chat loads their messages anew when the database stays away", async () => {
      const { id: cyd } = await db.user.create({ data: { name: "Cyd", email: "cyd@test.com" } });
      const other = await app.as(user(cyd)).chatService.createChat({ title: "Elsewhere" });
      const socket = await app.connect(user(cyd));
      expect((await subscribeScope(socket, "messageService", "byChat", other.id)).ok).toBe(true);
      app.frames.clear();

      line.loseAnswerTo("COMMIT");
      const message = { id: randomUUID(), chatId, text: "Is anybody there?" };
      const sent = timed(app.as(user(ada)).messageService.postMessage(message));
      await vi.waitFor(async () => {
        expect(await direct.prisma.message.count({ where: { chatId } })).toBe(1);
      });
      // Also quickdraw's own look for the message gets no answer
      line.goSilent();
      expect(codeOf((await sent).error)).toBe("TIMEOUT");
      await new Promise((go) => {
        setTimeout(go, 3 * LIMIT);
      });
      expect(app.frames({ event: "qd:c", userId: cyd })).toEqual([]);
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
