import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "http";
import { z } from "zod";
import { liveSession, prismaSessions } from "@fitzzero/quickdraw-core/server/auth";
import { testDb, testPrisma, resetDatabase } from "@project/db/testing";
import { registerDiscordActivityRoutes } from "../../auth/discord-activity.js";

/** Where the sessions are, and what signs them. */
const KEYS = {
  sessions: prismaSessions(testPrisma),
  jwtSecret: "discord-test-secret-of-at-least-32-characters",
};

/** The route's answer: the session's token, which the Activity signs in with. */
const answerSchema = z.object({ token: z.string() });

/**
 * The Discord token/user endpoints are stubbed via the deps injection —
 * this tests our side of the flow: code → session mint → { token } body,
 * account linking semantics, and failure handling.
 */
describe("Discord Activity auth", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.DISCORD_CLIENT_ID = "test-client-id";
    process.env.DISCORD_CLIENT_SECRET = "test-secret";

    const app = express();
    app.use(express.json());
    registerDiscordActivityRoutes(app, {
      keys: KEYS,
      db: testDb,
      exchangeCode: (code) => {
        if (code !== "good-code") return Promise.reject(new Error("bad code"));
        return Promise.resolve({
          access_token: "access-123",
          token_type: "Bearer",
          expires_in: 3600,
          refresh_token: "refresh-123",
          scope: "identify",
        });
      },
      fetchDiscordUser: () =>
        Promise.resolve({
          id: "discord-user-1",
          username: "snakefan",
          global_name: "Snake Fan",
          avatar: null,
        }),
    });

    server = createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        resolve();
      });
    });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    baseUrl = `http://localhost:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  async function exchange(code: string): Promise<Response> {
    return fetch(`${baseUrl}/auth/discord/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
  }

  it("exchanges a code for a session token and creates the user + session", async () => {
    const response = await exchange("good-code");
    expect(response.status).toBe(200);
    const { token } = answerSchema.parse(await response.json());
    expect(token).toBeTruthy();

    const user = await testPrisma.user.findFirst({
      where: { accounts: { some: { provider: "discord", providerAccountId: "discord-user-1" } } },
      select: { id: true, email: true, emailVerified: true, name: true },
    });
    expect(user?.name).toBe("Snake Fan");
    // identify scope has no email → the placeholder address, never verified
    expect(user?.email).toBe("discord-user-1@discord.local");
    expect(user?.emailVerified).toBe(false);

    // The token names a live session of that user, stored as an Activity sign-in
    const session = await liveSession(KEYS, token);
    expect(session?.userId).toBe(user?.id);
    const stored = await testPrisma.session.findUniqueOrThrow({ where: { id: session?.id ?? "" } });
    expect(stored.provider).toBe("discord-activity");
  });

  it("sets no cookie: the Activity signs in with the token it answers, in production too", async () => {
    vi.stubEnv("NODE_ENV", "production");
    // outside development and tests, no provider's token is stored as it is
    vi.stubEnv("ENCRYPTION_KEY", "0".repeat(64));
    try {
      const response = await exchange("good-code");
      expect(response.status).toBe(200);
      expect(response.headers.get("set-cookie")).toBeNull();
      const { accessToken } = await testPrisma.account.findFirstOrThrow();
      expect(accessToken).toBeTruthy();
      expect(accessToken).not.toContain("access-123");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("lets no cache keep the token it answers", async () => {
    const response = await exchange("good-code");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("reuses the same user across repeated activity logins", async () => {
    await exchange("good-code");
    await exchange("good-code");

    const count = await testPrisma.user.count({
      where: { accounts: { some: { provider: "discord", providerAccountId: "discord-user-1" } } },
    });
    expect(count).toBe(1);
  });

  it("links to an existing user who signed in via regular Discord OAuth", async () => {
    const existing = await testPrisma.user.create({
      data: {
        email: "real@person.dev",
        name: "Real Person",
        accounts: {
          create: { provider: "discord", providerAccountId: "discord-user-1" },
        },
      },
      select: { id: true },
    });

    const response = await exchange("good-code");
    const { token } = answerSchema.parse(await response.json());
    const session = await liveSession(KEYS, token);
    expect(session?.userId).toBe(existing.id);
  });

  it("signs in somebody whose name another user has, with digits after it", async () => {
    await testPrisma.user.create({ data: { email: "other@person.dev", name: "Snake Fan" } });

    const response = await exchange("good-code");
    expect(response.status).toBe(200);
    const { token } = answerSchema.parse(await response.json());
    const session = await liveSession(KEYS, token);
    const user = await testPrisma.user.findUniqueOrThrow({ where: { id: session?.userId ?? "" } });
    expect(user.name).toMatch(/^Snake Fan#\d{4}$/u);
  });

  it("rejects bad codes with 401 and malformed bodies with 400", async () => {
    const bad = await exchange("wrong-code");
    expect(bad.status).toBe(401);

    const malformed = await fetch(`${baseUrl}/auth/discord/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(malformed.status).toBe(400);
  });
});

/**
 * The route's own requests to Discord, with `fetch` stubbed: a request
 * Discord never answers ends at its time limit, and the sign-in fails.
 */
describe("Discord Activity auth when Discord does not answer", () => {
  const TOKEN_URL = "https://discord.com/api/oauth2/token";
  const USER_URL = "https://discord.com/api/users/@me";
  const realFetch = globalThis.fetch;
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.DISCORD_CLIENT_ID = "test-client-id";
    process.env.DISCORD_CLIENT_SECRET = "test-secret";
    const app = express();
    app.use(express.json());
    registerDiscordActivityRoutes(app, { keys: KEYS, db: testDb });
    server = createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        resolve();
      });
    });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    baseUrl = `http://localhost:${address.port}`;
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ["the token exchange", TOKEN_URL, [TOKEN_URL]],
    ["the user request", USER_URL, [TOKEN_URL, USER_URL]],
  ])("ends %s at its time limit", async (_name, silentUrl, expectedUrls) => {
    // the route's 10 seconds, passed at once
    const limit = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => AbortSignal.abort(new Error("timed out")));
    const asked: string[] = [];
    vi.stubGlobal("fetch", (url: string, init?: RequestInit): Promise<Response> => {
      asked.push(url);
      if (url !== silentUrl) {
        return Promise.resolve(Response.json({ access_token: "access", token_type: "Bearer" }));
      }
      // never answers: only its signal ends it
      return new Promise((_resolve, reject) => {
        if (init?.signal?.aborted === true) reject(new Error("timed out"));
      });
    });

    const response = await realFetch(`${baseUrl}/auth/discord/activity`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "good-code" }),
    });
    expect(response.status).toBe(401);
    expect(asked).toEqual(expectedUrls);
    expect(limit.mock.calls).toEqual(expectedUrls.map(() => [10_000]));
  });
});
