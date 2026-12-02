import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import express from "express";
import { z } from "zod";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { issueSession } from "@fitzzero/quickdraw-core/server/auth";
import { describeAccessMatrix } from "@fitzzero/quickdraw-core/testing";
import { testPrisma, resetDatabase, seedTestUsers } from "@project/db/testing";
import type { PushNotificationPayload } from "@project/shared";
import { pushService, type PushTransport } from "../../services/push-subscription/index.js";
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
    await subscribe(users.regular.id, "https://push.example.com/regular-1");

    const row = await testPrisma.pushSubscription.findUnique({
      where: { endpoint: "https://push.example.com/regular-1" },
    });
    expect(row?.userId).toBe(users.regular.id);
    expect(row?.p256dh).toBe(KEYS.p256dh);
  });

  it("upserts on re-subscribe instead of duplicating", async () => {
    await subscribe(users.regular.id, "https://push.example.com/regular-1");
    await subscribe(users.regular.id, "https://push.example.com/regular-1");

    expect(await testPrisma.pushSubscription.count({ where: { userId: users.regular.id } })).toBe(
      1,
    );
  });

  it("refuses anonymous callers", async () => {
    expect(
      await codeOf(
        app
          .as(null)
          .pushService.subscribePush({ endpoint: "https://push.example.com/anon", keys: KEYS }),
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

describe("PushService unsubscribePush", () => {
  it("removes the caller's endpoint", async () => {
    await subscribe(users.regular.id, "https://push.example.com/regular-1");
    await as(users.regular.id).pushService.unsubscribePush({
      endpoint: "https://push.example.com/regular-1",
    });
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });

  it("does not remove another user's endpoint", async () => {
    await subscribe(users.regular.id, "https://push.example.com/regular-1");
    await as(users.moderator.id).pushService.unsubscribePush({
      endpoint: "https://push.example.com/regular-1",
    });
    expect(await testPrisma.pushSubscription.count()).toBe(1);
  });
});

describe("PushService sendTestPush", () => {
  it("delivers to every subscription of the caller", async () => {
    await subscribe(users.regular.id, "https://push.example.com/device-1");
    await subscribe(users.regular.id, "https://push.example.com/device-2");

    const result = await as(users.regular.id).pushService.sendTestPush({});

    expect(result.sent).toBe(2);
    expect(sends).toHaveLength(2);
    expect(sends[0]?.payload.title).toBeTruthy();
  });

  it("prunes endpoints the push service reports gone (410)", async () => {
    await subscribe(users.regular.id, "https://push.example.com/expired");
    deadEndpoints.add("https://push.example.com/expired");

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
    await subscribe(users.regular.id, "https://push.example.com/offline-member");
    await subscribe(users.moderator.id, "https://push.example.com/online-member");
    await subscribe(users.admin.id, "https://push.example.com/sender");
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
    expect(send?.endpoint).toBe("https://push.example.com/offline-member");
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
    await subscribe(users.regular.id, "https://push.example.com/offline-member");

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
    await subscribe(users.regular.id, "https://push.example.com/expired");
    deadEndpoints.add("https://push.example.com/expired");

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
          endpoint: `https://push.example.com/row-${made}`,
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
          input: { endpoint: "https://push.example.com/matrix", keys: KEYS },
          allow: ["user", "pushAdmin"],
        },
        {
          method: "unsubscribePush",
          input: { endpoint: "https://push.example.com/matrix" },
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
      endpoint: "https://push.example.com/renewed",
      keys: KEYS,
    });
    expect(response.status).toBe(200);

    const row = await testPrisma.pushSubscription.findUnique({
      where: { endpoint: "https://push.example.com/renewed" },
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

    const endpoint = "https://push.example.com/from-cookie";
    const response = await resubscribeWithCookie(token, endpoint, { Origin: TEST_WEB_ORIGIN });
    expect(response.status).toBe(200);

    const row = await testPrisma.pushSubscription.findUnique({ where: { endpoint } });
    expect(row?.userId).toBe(users.regular.id);
  });

  it("refuses the session cookie from another site's page (403), writing nothing", async () => {
    const { token } = await issueSession(keys, users.regular.id, { provider: "test" });

    // a cross-site page's fetch (or form) carrying the user's cookie
    const endpoint = "https://push.example.com/cross-site";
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
    const revoked = await withToken(`Bearer ${revokedSession.token}`, "https://push.example.com/a");
    expect(revoked.status).toBe(401);
    const garbage = await withToken("Bearer not-a-session-token", "https://push.example.com/b");
    expect(garbage.status).toBe(401);
    expect(await testPrisma.pushSubscription.count()).toBe(0);

    // a live token renews for its own user, whoever the cookie names
    const live = await issueSession(keys, users.moderator.id, { provider: "test" });
    const endpoint = "https://push.example.com/token-user";
    expect((await withToken(`Bearer ${live.token}`, endpoint)).status).toBe(200);
    const row = await testPrisma.pushSubscription.findUnique({ where: { endpoint } });
    expect(row?.userId).toBe(users.moderator.id);
  });

  it("rejects unauthenticated requests, and signed-out sessions, with 401", async () => {
    const anonymous = await resubscribe(null, {
      endpoint: "https://push.example.com/renewed",
      keys: KEYS,
    });
    expect(anonymous.status).toBe(401);

    const { session, token } = await issueSession(keys, users.regular.id, { provider: "test" });
    await keys.sessions.revoke(session.id);
    const revoked = await resubscribe(token, {
      endpoint: "https://push.example.com/renewed",
      keys: KEYS,
    });
    expect(revoked.status).toBe(401);
  });

  it("rejects malformed bodies with 400", async () => {
    const { token } = await issueSession(keys, users.regular.id, { provider: "test" });
    const response = await resubscribe(token, { endpoint: "not-a-url" });
    expect(response.status).toBe(400);
  });
});
