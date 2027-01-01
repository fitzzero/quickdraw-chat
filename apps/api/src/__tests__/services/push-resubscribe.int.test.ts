// The route by which a service worker renews its push subscription, on the whole app: its cookie
// check goes by the origins that the sign-in allows (the web app's, TEST_WEB_ORIGIN).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { issueSession } from "@fitzzero/quickdraw-core/server/auth";
import { resetDatabase, seedTestUsers, testPrisma } from "@project/db/testing";
import { OUTSIDE_THE_LIST } from "../utils/no-push-service.js";
import { serveApp, TEST_WEB_ORIGIN, type ServedApp } from "../utils/auth.js";

const KEYS = { p256dh: "test-p256dh-key", auth: "test-auth-secret" };

let app: ServedApp;
let users: Awaited<ReturnType<typeof seedTestUsers>>;

// A server for each test, since the route takes 20 requests in a quarter of an hour
beforeEach(async () => {
  await resetDatabase();
  users = await seedTestUsers();
  app = await serveApp();
});
afterEach(async () => {
  await app.close();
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
    const { token } = await issueSession(app.keys, users.regular.id, { provider: "test" });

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
    const { token } = await issueSession(app.keys, users.regular.id, { provider: "test" });

    const endpoint = "https://fcm.googleapis.com/fcm/send/from-cookie";
    const response = await resubscribeWithCookie(token, endpoint, { Origin: TEST_WEB_ORIGIN });
    expect(response.status).toBe(200);

    const row = await testPrisma.pushSubscription.findUnique({ where: { endpoint } });
    expect(row?.userId).toBe(users.regular.id);
  });

  it("refuses the session cookie from another site's page (403), writing nothing", async () => {
    const { token } = await issueSession(app.keys, users.regular.id, { provider: "test" });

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
    const cookie = await issueSession(app.keys, users.regular.id, { provider: "test" });
    async function withToken(authorization: string, endpoint: string): Promise<Response> {
      return resubscribeWithCookie(cookie.token, endpoint, {
        Origin: TEST_WEB_ORIGIN,
        Authorization: authorization,
      });
    }

    const revokedSession = await issueSession(app.keys, users.moderator.id, { provider: "test" });
    await app.keys.sessions.revoke(revokedSession.session.id);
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
    const live = await issueSession(app.keys, users.moderator.id, { provider: "test" });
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

    const { session, token } = await issueSession(app.keys, users.regular.id, { provider: "test" });
    await app.keys.sessions.revoke(session.id);
    const revoked = await resubscribe(token, {
      endpoint: "https://fcm.googleapis.com/fcm/send/renewed",
      keys: KEYS,
    });
    expect(revoked.status).toBe(401);
  });

  it.each(OUTSIDE_THE_LIST)("refuses %s with 400", async (endpoint) => {
    const { token } = await issueSession(app.keys, users.regular.id, { provider: "test" });
    const response = await resubscribe(token, { endpoint, keys: KEYS });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "VALIDATION" });
    expect(await testPrisma.pushSubscription.count()).toBe(0);
  });

  it("rejects malformed bodies with 400", async () => {
    const { token } = await issueSession(app.keys, users.regular.id, { provider: "test" });
    const response = await resubscribe(token, { endpoint: "not-a-url" });
    expect(response.status).toBe(400);
  });
});
