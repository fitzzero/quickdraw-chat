import { createServer, type Server, type Socket } from "node:net";
import { describe, it, expect, beforeAll, afterAll, beforeEach, onTestFinished, vi } from "vitest";
import express from "express";
import webpush from "web-push";
import { z } from "zod";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { issueSession } from "@fitzzero/quickdraw-core/server/auth";
import { describeAccessMatrix } from "@fitzzero/quickdraw-core/testing";
import { testPrisma, resetDatabase, seedTestUsers } from "@project/db/testing";
import type { PushNotificationPayload } from "@project/shared";
import {
  configurePush,
  createWebPushTransport,
  pushService,
  type PushTransport,
} from "../../services/push-subscription/index.js";
import { registerPushRoutes } from "../../services/push-subscription/rest.js";
import { agent, startTestApp, user, type ApiTestApp } from "../utils/app.js";
import { createTestAuth, TEST_WEB_ORIGIN } from "../utils/auth.js";
import { createTestChat } from "../factories/chat-factory.js";

const KEYS = { p256dh: "test-p256dh-key", auth: "test-auth-secret" };

type Users = Awaited<ReturnType<typeof seedTestUsers>>;

/** The payload a push carries to the service worker, read back from the transport. */
const payloadSchema = z.object({
  title: z.string(),
  body: z.string(),
  url: z.string(),
  tag: z.string().optional(),
}) satisfies z.ZodType<PushNotificationPayload>;

// Captured deliveries from the injected transport (cleared per test)
const sends: { endpoint: string; payload: PushNotificationPayload }[] = [];
const onlineUsers = new Set<string>();
const deadEndpoints = new Set<string>();

/** Addresses that are no https address of a push service in the list. */
const OUTSIDE_THE_LIST = [
  "https://push.example.com/device",
  "http://fcm.googleapis.com/fcm/send/device",
  "https://fcm.googleapis.com:8443/fcm/send/device",
  "https://fcm.googleapis.com.example.com/device",
  "https://notpush.apple.com/device",
  "https://push.example.com/?at=fcm.googleapis.com",
  "https://fcm.googleapis.com@push.example.com/device",
];

const transport: PushTransport = (subscription, payload) => {
  if (deadEndpoints.has(subscription.endpoint)) {
    return Promise.reject(Object.assign(new Error("gone"), { statusCode: 410 }));
  }
  sends.push({
    endpoint: subscription.endpoint,
    payload: payloadSchema.parse(JSON.parse(payload)),
  });
  return Promise.resolve();
};

// The app's sign-in, as index.ts builds it: the REST route takes the same
// session keys as the auth routes, whose allowed origins its cookie check
// applies (the web app's, TEST_WEB_ORIGIN)
const { keys } = createTestAuth();

let app: ApiTestApp;
let users: Users;

beforeAll(async () => {
  // The service-worker REST route is served by the test server too
  const routes = express();
  routes.use(express.json());
  registerPushRoutes(routes, keys);
  app = await startTestApp({
    app: routes,
    push: { transport, isUserOnline: (userId) => Promise.resolve(onlineUsers.has(userId)) },
  });
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await resetDatabase();
  users = await seedTestUsers();
  sends.length = 0;
  onlineUsers.clear();
  deadEndpoints.clear();
});

function as(userId: string): ReturnType<ApiTestApp["as"]> {
  return app.as(user(userId));
}

async function codeOf(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return "allow";
  } catch (error) {
    return error instanceof QuickdrawError ? error.code : String(error);
  }
}

async function subscribe(userId: string, endpoint: string): Promise<void> {
  // over a socket, as the browser registers it
  const connection = await app.connect(user(userId));
  await connection.call.pushService.subscribePush({ endpoint, keys: KEYS });
  connection.close();
}

describe("PushService subscribePush", () => {
  it("registers an endpoint for the calling user", async () => {
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/regular-1");

    const row = await testPrisma.pushSubscription.findUnique({
      where: { endpoint: "https://fcm.googleapis.com/fcm/send/regular-1" },
    });
    expect(row?.userId).toBe(users.regular.id);
    expect(row?.p256dh).toBe(KEYS.p256dh);
  });

  it("upserts on re-subscribe instead of duplicating", async () => {
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/regular-1");
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/regular-1");

    expect(await testPrisma.pushSubscription.count({ where: { userId: users.regular.id } })).toBe(
      1,
    );
  });

  it("refuses anonymous callers", async () => {
    expect(
      await codeOf(
        app.as(null).pushService.subscribePush({
          endpoint: "https://fcm.googleapis.com/fcm/send/anon",
          keys: KEYS,
        }),
      ),
    ).toBe("UNAUTHENTICATED");
  });

  it("refuses non-URL endpoints", async () => {
    expect(
      await codeOf(
        as(users.regular.id).pushService.subscribePush({
          endpoint: "not-a-url",
          keys: KEYS,
        }),
      ),
    ).toBe("VALIDATION");
  });
});

describe("PushService push service hosts", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/device",
    "https://jmt17.google.com/fcm/send/device",
    "https://updates.push.services.mozilla.com/wpush/v2/device",
    "https://web.push.apple.com/device",
    "https://sg2p.notify.windows.com/w/?token=device",
  ])("takes %s", async (endpoint) => {
    await subscribe(users.regular.id, endpoint);
    expect(await testPrisma.pushSubscription.count({ where: { endpoint } })).toBe(1);
  });

  it.each(OUTSIDE_THE_LIST)("refuses %s over the socket", async (endpoint) => {
    expect(await codeOf(subscribe(users.regular.id, endpoint))).toBe("VALIDATION");
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });

  it("removes a stored row of another host at the next send, without sending to it", async () => {
    const stored = "https://push.example.com/stored-before";
    await testPrisma.pushSubscription.create({
      data: { userId: users.regular.id, endpoint: stored, ...KEYS },
    });
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/device");

    expect(await as(users.regular.id).pushService.sendTestPush({})).toEqual({ sent: 1 });

    expect(sends.map((send) => send.endpoint)).toEqual([
      "https://fcm.googleapis.com/fcm/send/device",
    ]);
    expect(await testPrisma.pushSubscription.count({ where: { endpoint: stored } })).toBe(0);
  });

  it("still lets a user remove a stored row of another host", async () => {
    const endpoint = "https://push.example.com/stored-before";
    await testPrisma.pushSubscription.create({
      data: { userId: users.regular.id, endpoint, ...KEYS },
    });
    await as(users.regular.id).pushService.unsubscribePush({ endpoint });
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });
});

describe("PushService web-push transport", () => {
  const LIMIT_MS = 1500;
  /** Keys as a browser makes them: web-push encrypts with these. */
  const browserKeys = {
    p256dh: webpush.generateVAPIDKeys().publicKey,
    auth: Buffer.alloc(16, 1).toString("base64url"),
  };

  /** A push service on this machine, which does `answer` with each connection. */
  async function listen(
    answer: (socket: Socket) => void,
  ): Promise<{ url: string; open: Set<Socket>; taken: () => number }> {
    const open = new Set<Socket>();
    let taken = 0;
    const server: Server = createServer((socket) => {
      taken += 1;
      open.add(socket);
      socket.on("close", () => open.delete(socket));
      socket.on("error", () => undefined);
      socket.once("data", () => {
        answer(socket);
      });
    });
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", resolve);
    });
    onTestFinished(() => {
      for (const socket of open) socket.destroy();
      server.close();
    });
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("no port");
    return { url: `http://127.0.0.1:${address.port}/`, open, taken: () => taken };
  }

  const answering =
    (status: string) =>
    (socket: Socket): void => {
      socket.end(`HTTP/1.1 ${status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`);
    };

  /** Writes `start`, then a byte every now and then, for as long as it's let. */
  const dripping =
    (start: string, everyMs: number) =>
    (socket: Socket): void => {
      socket.write(start);
      const timer = setInterval(() => socket.write("a"), everyMs);
      socket.on("close", () => {
        clearInterval(timer);
      });
    };

  /** The app's own transport, with each device's address led to a listener here. */
  function deliverTo(urls: ReadonlyMap<string, string>, limitMs = LIMIT_MS): void {
    const vapid = webpush.generateVAPIDKeys();
    vi.stubEnv("VAPID_PUBLIC_KEY", vapid.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");
    const real = createWebPushTransport(limitMs);
    if (!real) throw new Error("no transport");
    const isUserOnline = (userId: string): Promise<boolean> =>
      Promise.resolve(onlineUsers.has(userId));
    configurePush({
      transport: ({ endpoint }, payload) =>
        real({ endpoint: urls.get(endpoint) ?? endpoint, keys: browserKeys }, payload),
      isUserOnline,
    });
    onTestFinished(() => {
      vi.unstubAllEnvs();
      configurePush({ transport, isUserOnline });
    });
  }

  const STUCK = "https://fcm.googleapis.com/fcm/send/stuck";
  const WORKING = "https://fcm.googleapis.com/fcm/send/working";

  it.each([
    ["never answers", () => undefined],
    ["sends a byte of its answer now and then", dripping("HTTP/1.1 201 Created\r\nX-Slow: ", 200)],
  ])("ends a send to a service that %s, and the other device gets its push", async (_, answer) => {
    const [stuck, working] = await Promise.all([listen(answer), listen(answering("201 Created"))]);
    deliverTo(
      new Map([
        [STUCK, stuck.url],
        [WORKING, working.url],
      ]),
    );
    await subscribe(users.regular.id, STUCK);
    await subscribe(users.regular.id, WORKING);

    const started = performance.now();
    expect(await as(users.regular.id).pushService.sendTestPush({})).toEqual({ sent: 1 });
    expect(performance.now() - started).toBeGreaterThanOrEqual(LIMIT_MS - 50);

    expect([stuck.taken(), working.taken()]).toEqual([1, 1]);
    await vi.waitFor(() => {
      expect(stuck.open.size).toBe(0);
    });
    // a slow device is no dead one: it stays registered
    expect(await testPrisma.pushSubscription.count()).toBe(2);
  });

  it("keeps no connection to a service whose answer has no end", async () => {
    const endless = await listen(
      dripping("HTTP/1.1 201 Created\r\nContent-Length: 100000\r\n\r\n", 200),
    );
    deliverTo(new Map([[WORKING, endless.url]]));
    await subscribe(users.regular.id, WORKING);

    expect(await as(users.regular.id).pushService.sendTestPush({})).toEqual({ sent: 1 });
    await vi.waitFor(() => {
      expect(endless.open.size).toBe(0);
    });
  });

  it.each([
    ["404 Not Found", 0],
    ["410 Gone", 0],
    ["503 Service Unavailable", 1],
  ])("after a %s, %i subscriptions are left", async (status, left) => {
    const service = await listen(answering(status));
    deliverTo(new Map([[WORKING, service.url]]));
    await subscribe(users.regular.id, WORKING);

    expect(await as(users.regular.id).pushService.sendTestPush({})).toEqual({ sent: 0 });
    expect(await testPrisma.pushSubscription.count()).toBe(left);
  });

  it("follows no redirect", async () => {
    const target = await listen(answering("201 Created"));
    const service = await listen((socket) => {
      socket.end(
        `HTTP/1.1 307 Temporary Redirect\r\nLocation: ${target.url}\r\nContent-Length: 0\r\n\r\n`,
      );
    });
    deliverTo(new Map([[WORKING, service.url]]));
    await subscribe(users.regular.id, WORKING);

    expect(await as(users.regular.id).pushService.sendTestPush({})).toEqual({ sent: 0 });
    expect(target.taken()).toBe(0);
  });
});

describe("PushService unsubscribePush", () => {
  it("removes the caller's endpoint", async () => {
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/regular-1");
    await as(users.regular.id).pushService.unsubscribePush({
      endpoint: "https://fcm.googleapis.com/fcm/send/regular-1",
    });
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });

  it("does not remove another user's endpoint", async () => {
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/regular-1");
    await as(users.moderator.id).pushService.unsubscribePush({
      endpoint: "https://fcm.googleapis.com/fcm/send/regular-1",
    });
    expect(await testPrisma.pushSubscription.count()).toBe(1);
  });
});

describe("PushService sendTestPush", () => {
  it("delivers to every subscription of the caller", async () => {
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/device-1");
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/device-2");

    const result = await as(users.regular.id).pushService.sendTestPush({});

    expect(result.sent).toBe(2);
    expect(sends).toHaveLength(2);
    expect(sends[0]?.payload.title).toBeTruthy();
  });

  it("prunes endpoints the push service reports gone (410)", async () => {
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/expired");
    deadEndpoints.add("https://fcm.googleapis.com/fcm/send/expired");

    const result = await as(users.regular.id).pushService.sendTestPush({});

    expect(result.sent).toBe(0);
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });
});

describe("PushService new-message pushes", () => {
  it("notifies offline members only, never the sender", async () => {
    const chat = await createTestChat({
      title: "Push Chat",
      members: [
        { userId: users.admin.id }, // sender
        { userId: users.regular.id }, // offline → should get a push
        { userId: users.moderator.id }, // online → skipped
      ],
    });
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/offline-member");
    await subscribe(users.moderator.id, "https://fcm.googleapis.com/fcm/send/online-member");
    await subscribe(users.admin.id, "https://fcm.googleapis.com/fcm/send/sender");
    onlineUsers.add(users.moderator.id);

    await as(users.admin.id).messageService.postMessage({
      chatId: chat.id,
      content: "Hello offline friends",
    });

    // the push goes out fire-and-forget after the post: wait for delivery
    await vi.waitFor(() => {
      expect(sends).toHaveLength(1);
    });
    const send = sends[0];
    expect(send?.endpoint).toBe("https://fcm.googleapis.com/fcm/send/offline-member");
    expect(send?.payload.title).toBe("Push Chat");
    expect(send?.payload.body).toContain("Hello offline friends");
    expect(send?.payload.url).toBe(`/chats/${chat.id}`);
    expect(send?.payload.tag).toBe(`chat-${chat.id}`);
  });

  it("truncates long message previews", async () => {
    const chat = await createTestChat({
      title: "Push Chat",
      members: [{ userId: users.admin.id }, { userId: users.regular.id }],
    });
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/offline-member");

    await as(users.admin.id).messageService.postMessage({
      chatId: chat.id,
      content: "x".repeat(500),
    });

    await vi.waitFor(() => {
      expect(sends).toHaveLength(1);
    });
    expect(sends[0]?.payload.body.length).toBeLessThanOrEqual(140);
    expect(sends[0]?.payload.body.endsWith("…")).toBe(true);
  });

  it("prunes a member's dead endpoint after the post has answered", async () => {
    const chat = await createTestChat({
      title: "Push Chat",
      members: [{ userId: users.admin.id }, { userId: users.regular.id }],
    });
    await subscribe(users.regular.id, "https://fcm.googleapis.com/fcm/send/expired");
    deadEndpoints.add("https://fcm.googleapis.com/fcm/send/expired");

    // the push runs detached (a unit of work of its own): the post answers
    // first, the endpoint is deleted when the push service has refused it
    await as(users.admin.id).messageService.postMessage({ chatId: chat.id, content: "Anyone?" });

    await vi.waitFor(async () => {
      expect(await testPrisma.pushSubscription.count()).toBe(0);
    });
    expect(sends).toHaveLength(0);
  });
});

describe("PushService access matrix", () => {
  it("admits each method's callers", async () => {
    // an endpoint the admin screens read, and one of its own for each cell that deletes one
    let made = 0;
    const endpoint = async (): Promise<{ id: string }> => {
      made += 1;
      return testPrisma.pushSubscription.create({
        data: {
          userId: users.regular.id,
          endpoint: `https://fcm.googleapis.com/fcm/send/row-${made}`,
          ...KEYS,
        },
        select: { id: true },
      });
    };
    const endpointRow = await endpoint();
    const doomed = endpoint;

    await describeAccessMatrix(app, {
      service: pushService,
      principals: {
        user: user(users.regular.id),
        pushAdmin: { ...user(users.admin.id), serviceAccess: { pushService: "Admin" } },
        // agents acting for those two (the MCP server's kind): refused on every
        // method (kinds: ["user"]), whatever their grants
        agent: agent(users.regular.id),
        agentAdmin: { ...agent(users.admin.id), serviceAccess: { pushService: "Admin" } },
      },
      cases: [
        {
          method: "subscribePush",
          input: { endpoint: "https://fcm.googleapis.com/fcm/send/matrix", keys: KEYS },
          allow: ["user", "pushAdmin"],
        },
        {
          method: "unsubscribePush",
          input: { endpoint: "https://fcm.googleapis.com/fcm/send/matrix" },
          allow: ["user", "pushAdmin"],
        },
        { method: "sendTestPush", input: {}, allow: ["user", "pushAdmin"] },
        { method: "adminList", input: {}, allow: ["pushAdmin"] },
        { method: "adminGet", input: { id: endpointRow.id }, allow: ["pushAdmin"] },
        { method: "adminDelete", input: doomed, allow: ["pushAdmin"] },
        { method: "adminMeta", input: {}, allow: ["pushAdmin"] },
        { method: "adminSubscribers", input: { id: endpointRow.id }, allow: ["pushAdmin"] },
        { method: "adminReemit", input: { id: endpointRow.id }, allow: ["pushAdmin"] },
      ],
    });
  });
});

describe("Push resubscribe REST", () => {
  async function resubscribe(token: string | null, body: unknown): Promise<Response> {
    return fetch(`${app.url}/api/push/resubscribe`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
    });
  }

  it("renews a subscription for the session's user", async () => {
    const { token } = await issueSession(keys, users.regular.id, { provider: "test" });

    const response = await resubscribe(token, {
      endpoint: "https://fcm.googleapis.com/fcm/send/renewed",
      keys: KEYS,
    });
    expect(response.status).toBe(200);

    const row = await testPrisma.pushSubscription.findUnique({
      where: { endpoint: "https://fcm.googleapis.com/fcm/send/renewed" },
    });
    expect(row?.userId).toBe(users.regular.id);
  });

  /** The renewal with the session cookie and `headers`, as a page or a service worker sends it. */
  async function resubscribeWithCookie(
    token: string,
    endpoint: string,
    headers: Record<string, string>,
  ): Promise<Response> {
    return fetch(`${app.url}/api/push/resubscribe`, {
      method: "POST",
      // plain HTTP: the cookie is `session` (`__Host-session` over HTTPS)
      headers: { "Content-Type": "application/json", Cookie: `session=${token}`, ...headers },
      body: JSON.stringify({ endpoint, keys: KEYS }),
    });
  }

  it("takes the session cookie the service worker sends, from the web app's origin", async () => {
    const { token } = await issueSession(keys, users.regular.id, { provider: "test" });

    const endpoint = "https://fcm.googleapis.com/fcm/send/from-cookie";
    const response = await resubscribeWithCookie(token, endpoint, { Origin: TEST_WEB_ORIGIN });
    expect(response.status).toBe(200);

    const row = await testPrisma.pushSubscription.findUnique({ where: { endpoint } });
    expect(row?.userId).toBe(users.regular.id);
  });

  it("refuses the session cookie from another site's page (403), writing nothing", async () => {
    const { token } = await issueSession(keys, users.regular.id, { provider: "test" });

    // a cross-site page's fetch (or form) carrying the user's cookie
    const endpoint = "https://fcm.googleapis.com/fcm/send/cross-site";
    const crossSite = await resubscribeWithCookie(token, endpoint, {
      Origin: "http://evil.example.com",
    });
    expect(crossSite.status).toBe(403);
    expect(await crossSite.json()).toMatchObject({ error: "FORBIDDEN" });
    // without an Origin, but saying another site sent it
    const flagged = await resubscribeWithCookie(token, endpoint, {
      "Sec-Fetch-Site": "cross-site",
    });
    expect(flagged.status).toBe(403);
    expect(await testPrisma.pushSubscription.findUnique({ where: { endpoint } })).toBeNull();

    // a bearer token is no ambient credential: no Origin rule
    const bearer = await fetch(`${app.url}/api/push/resubscribe`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        Origin: "http://evil.example.com",
      },
      body: JSON.stringify({ endpoint, keys: KEYS }),
    });
    expect(bearer.status).toBe(200);
  });

  it("decides by a Bearer token alone beside the cookie: a bad one answers 401, never the cookie's user", async () => {
    // the web app's own cookie, from its origin, on every request below
    const cookie = await issueSession(keys, users.regular.id, { provider: "test" });
    async function withToken(authorization: string, endpoint: string): Promise<Response> {
      return resubscribeWithCookie(cookie.token, endpoint, {
        Origin: TEST_WEB_ORIGIN,
        Authorization: authorization,
      });
    }

    const revokedSession = await issueSession(keys, users.moderator.id, { provider: "test" });
    await keys.sessions.revoke(revokedSession.session.id);
    const revoked = await withToken(
      `Bearer ${revokedSession.token}`,
      "https://fcm.googleapis.com/fcm/send/a",
    );
    expect(revoked.status).toBe(401);
    const garbage = await withToken(
      "Bearer not-a-session-token",
      "https://fcm.googleapis.com/fcm/send/b",
    );
    expect(garbage.status).toBe(401);
    expect(await testPrisma.pushSubscription.count()).toBe(0);

    // a live token renews for its own user, whoever the cookie names
    const live = await issueSession(keys, users.moderator.id, { provider: "test" });
    const endpoint = "https://fcm.googleapis.com/fcm/send/token-user";
    expect((await withToken(`Bearer ${live.token}`, endpoint)).status).toBe(200);
    const row = await testPrisma.pushSubscription.findUnique({ where: { endpoint } });
    expect(row?.userId).toBe(users.moderator.id);
  });

  it("rejects unauthenticated requests, and signed-out sessions, with 401", async () => {
    const anonymous = await resubscribe(null, {
      endpoint: "https://fcm.googleapis.com/fcm/send/renewed",
      keys: KEYS,
    });
    expect(anonymous.status).toBe(401);

    const { session, token } = await issueSession(keys, users.regular.id, { provider: "test" });
    await keys.sessions.revoke(session.id);
    const revoked = await resubscribe(token, {
      endpoint: "https://fcm.googleapis.com/fcm/send/renewed",
      keys: KEYS,
    });
    expect(revoked.status).toBe(401);
  });

  it.each(OUTSIDE_THE_LIST)("refuses %s with 400", async (endpoint) => {
    const { token } = await issueSession(keys, users.regular.id, { provider: "test" });
    const response = await resubscribe(token, { endpoint, keys: KEYS });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "VALIDATION" });
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });

  it("rejects malformed bodies with 400", async () => {
    const { token } = await issueSession(keys, users.regular.id, { provider: "test" });
    const response = await resubscribe(token, { endpoint: "not-a-url" });
    expect(response.status).toBe(400);
  });
});
